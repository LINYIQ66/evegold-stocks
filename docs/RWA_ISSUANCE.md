# Ethereum RWA issuance

This feature lets a signed-in user issue an ERC-20 RWA token from the crypto section.

## What the user does

1. Open **RWA 发币** from the sidebar, Trading, or Wallet.
2. Select a browser wallet. On a phone, open EVE in MetaMask and sign in there before filling the form.
3. Switch the wallet to **Sepolia**. The page requests this automatically.
4. Enter project information: name, symbol, introduction, asset type, underlying asset details, mint amount, decimals, and recipient address.
5. Click **部署合约并铸造**. The wallet signs a real contract-creation transaction. The constructor writes the project metadata and mints the initial supply.
6. After the receipt is confirmed, the app stores the project, contract address, transaction hash, network, and status. The result includes Sepolia Etherscan links.

Supported asset types:

- Gold and precious metals
- Other commodities
- Real estate
- Funds and treasuries
- Custom projects

This sandbox has no KYC gate. Sign in and verify the deploying wallet under Account on https://app.evemetal.com first. Test tokens have no platform redemption rights. Project details are public on the test network.

## Networks

- Default and supported issuance network: **Sepolia** (`chainId` 11155111).
- Ethereum mainnet is not enabled.
- No mainnet private key is stored in this repository.
- The app does not hold a deployer key. The connected wallet signs deployment and mint.

## What must be available

- An EIP-6963 or legacy browser wallet
- Sepolia ETH for gas
- Base44 `RwaIssuance` entity synced from `base44/entities/RwaIssuance.jsonc`
- Base44 function `recordRwaIssuance` for server-side receipt checks

Only the server writes records. It verifies the Sepolia transaction, bound deployer, compiled creation code, constructor arguments and original mint event. Retry verification with the saved transaction if confirmation is delayed. Never redeploy to retry saving.

## Local verification

```bash
npm install
npm run compile:rwa
npm test
```

`tests/rwaIssuance.test.js` compiles the contract and deploys plus mints in an isolated EthereumJS VM.
