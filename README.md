**Welcome to your Base44 project** 

**About**

View and Edit  your app on [Base44.com](http://Base44.com) 

This project contains everything you need to run your app locally.

**Edit the code in your local development environment**

Any change pushed to the repo will also be reflected in the Base44 Builder.

**Prerequisites:** 

1. Clone the repository using the project's Git URL 
2. Navigate to the project directory
3. Install dependencies: `npm install`
4. Create an `.env.local` file and set the right environment variables

```
VITE_BASE44_APP_ID=your_app_id
VITE_BASE44_APP_BASE_URL=your_backend_url

e.g.
VITE_BASE44_APP_ID=cbef744a8545c389ef439ea6
VITE_BASE44_APP_BASE_URL=https://my-to-do-list-81bfaad7.base44.app
```

Run the app: `npm run dev`

**Ethereum RWA issuance**

Crypto-section issuance lives at `/RwaIssuance`. Signed-in users first bind their wallet under Account, then select their browser wallet, define an ERC-20 RWA contract, and mint test tokens on Sepolia. See [docs/RWA_ISSUANCE.md](docs/RWA_ISSUANCE.md).

**Web3 wallet verification**

The guest sign-in screen keeps the existing Base44 login and adds Sign-In with Ethereum verification. The picker detects EIP-6963 and legacy browser wallets. A phone link or locally rendered QR opens the public page inside MetaMask. Sign in to the same EVE account there before binding. The QR contains no session or signature. The server issues a single-use nonce, verifies `personal_sign`, and binds the recovered address to the current Base44 user. A connected address alone is not treated as login. Base44 cannot mint an app session from a wallet signature, so wallet verification without an existing platform session does not open wallet, trading, or account pages. Publish the `WalletAuthNonce` and `VerificationGuard` entities, `walletAuth` function, and User `wallet_address` fields before using this in production.

**Publish your changes**

Open [Base44.com](http://Base44.com) and click on Publish.

**Docs & Support**

Documentation: [https://docs.base44.com/Integrations/Using-GitHub](https://docs.base44.com/Integrations/Using-GitHub)

Support: [https://app.base44.com/support](https://app.base44.com/support)
