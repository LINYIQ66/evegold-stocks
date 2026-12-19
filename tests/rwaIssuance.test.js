import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import ganache from 'ganache'
import { BrowserProvider, Contract, ContractFactory } from 'ethers'
import {
  RWA_ASSET_TYPES,
  parseTokenAmount,
  validateIssuanceForm
} from '../base44/shared/rwaIssuance.js'

const compile = spawnSync(process.execPath, ['scripts/compile-rwa-token.mjs'], {
  cwd: new URL('..', import.meta.url),
  encoding: 'utf8'
})

test('RWA contract compiles to non-empty bytecode', () => {
  assert.equal(compile.status, 0, compile.stderr || compile.stdout)
  const artifact = JSON.parse(readFileSync(new URL('../src/lib/rwa/RwaToken.json', import.meta.url), 'utf8'))
  assert.equal(artifact.contractName, 'RwaToken')
  assert.ok(artifact.bytecode.startsWith('0x') && artifact.bytecode.length > 100)
  assert.ok(artifact.abi.some(item => item.name === 'mint'))
  assert.ok(artifact.abi.some(item => item.type === 'constructor'))
})

test('issuance form accepts every common RWA asset model and rejects incomplete input', () => {
  assert.deepEqual(RWA_ASSET_TYPES.map(item => item.id), [
    'gold_precious_metals',
    'commodities',
    'real_estate',
    'funds_treasuries',
    'custom'
  ])

  const valid = validateIssuanceForm({
    projectName: 'Harbor Warehouse Gold',
    tokenName: 'Harbor Gold',
    symbol: 'hgold',
    description: 'Allocated gold held in a bonded warehouse.',
    assetType: 'gold_precious_metals',
    underlyingAsset: 'LBMA bars, vault receipt HW-2026-01',
    totalSupply: '1000.5',
    decimals: 18,
    recipient: '0x1111111111111111111111111111111111111111',
    network: 'sepolia'
  })
  assert.equal(valid.ok, true)
  assert.equal(valid.value.symbol, 'HGOLD')

  for (const assetType of RWA_ASSET_TYPES.map(item => item.id)) {
    const next = validateIssuanceForm({ ...valid.value, assetType, projectName: 'Project ' + assetType })
    assert.equal(next.ok, true, assetType)
  }

  const invalid = validateIssuanceForm({
    projectName: 'A',
    symbol: 'x',
    description: 'short',
    assetType: 'equity',
    underlyingAsset: '',
    totalSupply: '0',
    decimals: 19,
    recipient: 'not-an-address',
    network: 'mainnet'
  })
  assert.equal(invalid.ok, false)
  assert.ok(invalid.errors.assetType)
  assert.ok(invalid.errors.recipient)
  assert.throws(() => parseTokenAmount('1.123', 2))
})

test('deploys and mints RwaToken on a local chain with a real receipt', async () => {
  const artifact = JSON.parse(readFileSync(new URL('../contracts/RwaToken.json', import.meta.url), 'utf8'))
  const chain = ganache.provider({ logging: { quiet: true }, wallet: { totalAccounts: 2 } })
  const provider = new BrowserProvider(chain)
  const accounts = await chain.request({ method: 'eth_accounts', params: [] })
  const owner = await provider.getSigner(accounts[0])
  const recipient = accounts[1]
  const supply = parseTokenAmount('2500.25', 2)

  const factory = new ContractFactory(artifact.abi, artifact.bytecode, owner)
  const contract = await factory.deploy(
    'Harbor Gold',
    'HGOLD',
    2,
    supply,
    recipient,
    'Harbor Warehouse Gold',
    'Allocated gold held in a bonded warehouse.',
    'gold_precious_metals',
    'LBMA bars, vault receipt HW-2026-01'
  )
  const deployTx = contract.deploymentTransaction()
  const receipt = await deployTx.wait()

  assert.equal(receipt.status, 1)
  assert.ok(receipt.hash)
  assert.ok(receipt.contractAddress)
  assert.equal(await contract.name(), 'Harbor Gold')
  assert.equal(await contract.symbol(), 'HGOLD')
  assert.equal(Number(await contract.decimals()), 2)
  assert.equal(await contract.totalSupply(), supply)
  assert.equal(await contract.balanceOf(recipient), supply)
  assert.equal(await contract.projectName(), 'Harbor Warehouse Gold')
  assert.equal(await contract.assetType(), 'gold_precious_metals')
  assert.equal((await contract.owner()).toLowerCase(), owner.address.toLowerCase())

  const token = new Contract(receipt.contractAddress, artifact.abi, owner)
  const extra = await token.mint(recipient, 100n)
  const extraReceipt = await extra.wait()
  assert.equal(extraReceipt.status, 1)
  assert.equal(await token.totalSupply(), supply + 100n)

  await chain.disconnect()
})
