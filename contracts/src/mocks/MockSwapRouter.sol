// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../interfaces/ISwapRouter.sol";

/**
 * @title MockSwapRouter
 * @notice Mock Uniswap V3 SwapRouter for testing.
 *         Simulates a swap by returning the amountOutMinimum from the params.
 */
contract MockSwapRouter is ISwapRouter {
    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut) {
        // Simulate a successful swap by returning the minimum expected output.
        // In tests, the vault's minOut is usually 0, so this returns the
        // vault-calculated effectiveMin (slippage-adjusted oracle price).
        return params.amountOutMinimum;
    }
}
