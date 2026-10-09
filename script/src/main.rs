use sp1_sdk::{include_elf, ProverClient, SP1Stdin, HashableKey, Elf, Prover, ProvingKey, ProveRequest};
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::Read;
use std::path::Path;

// Compile and load the guest program ELF automatically at build time
const ELF: Elf = include_elf!("zk-llm-program");

#[derive(Serialize, Deserialize, Debug)]
struct TestCase {
    features: Vec<f32>,
    scaled_features: Vec<i32>,
    probs: Vec<f32>,
    pred_class: usize,
    pred_token: usize,
    pred_word: String,
}

#[derive(Deserialize, Debug)]
struct OracleResponse {
    features: Vec<f32>,
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    let prove_flag = args.contains(&"--prove".to_string()) || std::env::var("SP1_PROVE").map(|v| v == "true" || v == "1").unwrap_or(false);

    // Default to mock prover for fast local execution if not in prove mode
    if std::env::var("SP1_PROVER").is_err() && !prove_flag {
        std::env::set_var("SP1_PROVER", "mock");
    }

    // 1. Initialize Prover Client
    let client = ProverClient::from_env().await;
    println!("SP1 ProverClient initialized.");
    if prove_flag {
        println!("Full Prover mode active (--prove). Setting up verifying and proving keys...");
    } else {
        println!("Execution/Simulation mode active (default). Skipping proving key setup.");
    }

    // 2. Load weights.bin dynamically
    let weights_path = Path::new("model/weights/weights.bin");
    if !weights_path.exists() {
        println!("Error: model/weights/weights.bin not found. Run Python model training first.");
        return;
    }
    let mut weights_file = File::open(weights_path).unwrap();
    let mut weights_bytes = Vec::new();
    weights_file.read_to_end(&mut weights_bytes).unwrap();
    println!("Loaded weights.bin: {} bytes", weights_bytes.len());

    // 3. Load or fetch features
    let mut features = None;
    let mut expected_pred_token = None;

    let oracle_url = std::env::var("ORACLE_URL")
        .unwrap_or_else(|_| "http://localhost:3000/api/oracle".to_string());
    
    println!("Trying to fetch live market features from oracle at {}...", oracle_url);
    match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .unwrap()
        .get(&oracle_url)
        .send()
        .await
    {
        Ok(res) => {
            if res.status().is_success() {
                if let Ok(oracle_res) = res.json::<OracleResponse>().await {
                    println!("✅ Successfully fetched {} features from oracle API!", oracle_res.features.len());
                    features = Some(oracle_res.features);
                } else {
                    println!("⚠️ Failed to parse oracle response JSON.");
                }
            } else {
                println!("⚠️ Oracle API returned status: {}", res.status());
            }
        }
        Err(e) => {
            println!("⚠️ Could not connect to oracle API: {}. (Is the Next.js dev server running?)", e);
        }
    }

    let (scaled_features, _is_live) = if let Some(feats) = features {
        let scaled: Vec<i32> = feats.iter().map(|f| (f * 1_000_000.0).round() as i32).collect();
        println!("Live Features: {:?}", feats);
        println!("Scaled Features: {:?}", scaled);
        (scaled, true)
    } else {
        println!("ℹ️ Falling back to static test case from model/weights/test_case.json...");
        let test_case_path = Path::new("model/weights/test_case.json");
        if !test_case_path.exists() {
            println!("Error: model/weights/test_case.json not found.");
            return;
        }
        
        let file = File::open(test_case_path).unwrap();
        let test_case: TestCase = serde_json::from_reader(file).unwrap();
        
        println!("Loaded Test Case from Python:");
        println!("  Features: {:?}", test_case.features);
        println!("  Scaled Features: {:?}", test_case.scaled_features);
        println!("  Expected Prediction: {} (token {})", test_case.pred_word, test_case.pred_token);
        expected_pred_token = Some(test_case.pred_token);
        (test_case.scaled_features, false)
    };

    // 4. Set up ZKVM inputs
    let mut stdin = SP1Stdin::new();
    stdin.write_slice(&weights_bytes);
    
    let mut input_features = [0i32; 15];
    for i in 0..15 {
        if i < scaled_features.len() {
            input_features[i] = scaled_features[i];
        }
    }
    stdin.write(&input_features);

    // 5. Simulate execution in the ZKVM
    println!("Running ZKVM simulation...");
    let (mut public_values, execution_report) = client.execute(ELF, stdin.clone()).await.unwrap();
    println!("Simulation executed successfully!");
    println!("  Cycle count: {}", execution_report.total_instruction_count());

    // Read the committed public values bytes
    let public_values_bytes = public_values.as_slice();
    println!("Committed Public Values Bytes: {} bytes", public_values_bytes.len());
    
    // Decode the committed public values manually
    // Types: (int256[15] features, uint256 actionToken, bytes32 weightsHash)
    // Size: 544 bytes
    if public_values_bytes.len() == 544 {
        let mut decoded_features = [0i32; 15];
        for i in 0..15 {
            let offset = i * 32;
            let chunk: [u8; 4] = public_values_bytes[offset + 28..offset + 32].try_into().unwrap();
            decoded_features[i] = i32::from_be_bytes(chunk);
        }
        
        let action_token_offset = 15 * 32;
        let action_token_chunk: [u8; 4] = public_values_bytes[action_token_offset + 28..action_token_offset + 32].try_into().unwrap();
        let action_token = u32::from_be_bytes(action_token_chunk);
        
        let weights_hash_offset = 16 * 32;
        let mut weights_hash = [0u8; 32];
        weights_hash.copy_from_slice(&public_values_bytes[weights_hash_offset..weights_hash_offset + 32]);
        
        println!("ZKVM Decoded Outputs:");
        println!("  Decoded Features: {:?}", decoded_features);
        println!("  Decoded Predicted Token: {}", action_token);
        println!("  Decoded Weights Hash (hex): 0x{}", hex::encode(weights_hash));
        
        let mapping = |t: u32| match t {
            14 => "BUY_ETH",
            15 => "BUY_USDC",
            16 => "HOLD",
            _ => "UNKNOWN",
        };
        
        println!("  Decoded Prediction: {}", mapping(action_token));
        
        if let Some(expected) = expected_pred_token {
            if action_token as usize == expected {
                println!("✅ Success: ZKVM output matches Python model prediction!");
            } else {
                println!("❌ Warning: ZKVM output ({}) differs from Python ({})", action_token, expected);
            }
        } else {
            println!("✅ Success: ZKVM output calculated on live oracle data!");
        }
    } else {
        println!("❌ Error: Public values bytes length is {}, expected 544", public_values_bytes.len());
    }

    // 6. Generate Proof (if requested)
    if prove_flag {
        println!("Generating Zero-Knowledge Proof (Groth16)... This may take a moment on CPU.");
        let pk = client.setup(ELF).await.unwrap();
        let vk = pk.verifying_key();
        println!("Model Image ID / Program VKey: {}", vk.bytes32());
        let proof = client.prove(&pk, stdin).groth16().await.unwrap();
        println!("✅ Proof generated successfully!");

        // Write proof file
        let mut proof_file = File::create("proof.json").unwrap();
        serde_json::to_writer_pretty(&mut proof_file, &proof).unwrap();
        println!("Proof saved to proof.json");

        // Print hex representation of proof for contract testing
        let proof_bytes = proof.bytes();
        println!("Proof bytes (hex): 0x{}", hex::encode(proof_bytes));
    }
}
