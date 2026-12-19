import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import solc from 'solc'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = resolve(root, 'contracts/RwaToken.sol')
const source = readFileSync(sourcePath, 'utf8')

const input = {
  language: 'Solidity',
  sources: {
    'RwaToken.sol': { content: source }
  },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'paris',
    outputSelection: {
      '*': {
        '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'metadata']
      }
    }
  }
}

const output = JSON.parse(solc.compile(JSON.stringify(input)))
const errors = (output.errors || []).filter(item => item.severity === 'error')
if (errors.length) {
  for (const error of errors) console.error(error.formattedMessage || error.message)
  process.exit(1)
}

const contract = output.contracts['RwaToken.sol'].RwaToken
const artifact = {
  contractName: 'RwaToken',
  sourceName: 'contracts/RwaToken.sol',
  compiler: solc.version(),
  abi: contract.abi,
  bytecode: '0x' + contract.evm.bytecode.object,
  deployedBytecode: '0x' + contract.evm.deployedBytecode.object
}

if (!artifact.bytecode || artifact.bytecode === '0x') {
  console.error('Compiler produced empty bytecode')
  process.exit(1)
}

const destinations = [
  resolve(root, 'src/lib/rwa/RwaToken.json'),
  resolve(root, 'contracts/RwaToken.json')
]

for (const destination of destinations) {
  mkdirSync(dirname(destination), { recursive: true })
  writeFileSync(destination, JSON.stringify(artifact, null, 2) + '\n')
}

console.log('Compiled RwaToken with', artifact.compiler)
console.log('ABI entries:', artifact.abi.length)
console.log('Bytecode bytes:', (artifact.bytecode.length - 2) / 2)
