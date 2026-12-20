import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createVM } from '@ethereumjs/vm'
import { createAddressFromString } from '@ethereumjs/util'
import { ContractFactory, getBytes, hexlify } from 'ethers'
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

test('deploys and mints RwaToken inside an isolated Ethereum VM', async () => {
  const artifact = JSON.parse(readFileSync(new URL('../contracts/RwaToken.json', import.meta.url), 'utf8'))
  const vm = await createVM()
  const owner = createAddressFromString('0x' + '11'.repeat(20))
  const recipient = '0x' + '22'.repeat(20)
  const supply = parseTokenAmount('2500.25', 2)

  const factory = new ContractFactory(artifact.abi, artifact.bytecode)
  const deploy = await factory.getDeployTransaction(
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
  const receipt = await vm.evm.runCall({caller: owner, data: getBytes(deploy.data), gasLimit: 6000000n})
  assert.equal(receipt.execResult.exceptionError, undefined)
  assert.ok(receipt.createdAddress)
  assert.ok(receipt.execResult.logs.length >= 2)
  const call = async (method, args = [], caller = owner) => {
    const data = getBytes(factory.interface.encodeFunctionData(method, args))
    const {execResult} = await vm.evm.runCall({caller, to:receipt.createdAddress, data, gasLimit: 500000n})
    if (execResult.exceptionError) throw Error(execResult.exceptionError.error)
    if (!execResult.returnValue.length) return
    return factory.interface.decodeFunctionResult(method, hexlify(execResult.returnValue))[0]
  }
  assert.equal(await call('name'), 'Harbor Gold')
  assert.equal(await call('symbol'), 'HGOLD')
  assert.equal(await call('decimals'), 2n)
  assert.equal(await call('totalSupply'), supply)
  assert.equal(await call('balanceOf', [recipient]), supply)
  assert.equal(await call('projectName'), 'Harbor Warehouse Gold')
  assert.equal(await call('assetType'), 'gold_precious_metals')
  assert.equal(await call('owner'), owner.toString())
  await assert.rejects(call('mint', [recipient, 100n], createAddressFromString(recipient)), /revert/)
  await call('mint', [recipient, 100n])
  assert.equal(await call('totalSupply'), supply + 100n)
})
