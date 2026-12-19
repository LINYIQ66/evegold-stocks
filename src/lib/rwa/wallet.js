import { BrowserProvider, Contract, ContractFactory, getAddress } from 'ethers'
import artifact from './RwaToken.json'
import {
  DEFAULT_RWA_NETWORK,
  getNetwork,
  parseTokenAmount,
  validateIssuanceForm
} from '../../../base44/shared/rwaIssuance.js'

function requireEthereum() {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('未检测到以太坊钱包。请安装 MetaMask（或其他注入 window.ethereum 的钱包）后刷新页面。')
  }
  return window.ethereum
}

export async function connectInjectedWallet() {
  const ethereum = requireEthereum()
  const provider = new BrowserProvider(ethereum)
  await provider.send('eth_requestAccounts', [])
  const signer = await provider.getSigner()
  const address = await signer.getAddress()
  const network = await provider.getNetwork()
  return { provider, signer, address, chainId: Number(network.chainId) }
}

export async function ensureNetwork(networkId = DEFAULT_RWA_NETWORK) {
  const target = getNetwork(networkId)
  if (!target) throw new Error('不支持的网络')
  const ethereum = requireEthereum()
  const current = await ethereum.request({ method: 'eth_chainId' })
  if (String(current).toLowerCase() === target.chainIdHex) return target

  try {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: target.chainIdHex }]
    })
  } catch (error) {
    if (error?.code === 4902 && networkId === 'sepolia') {
      await ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: target.chainIdHex,
          chainName: 'Sepolia',
          nativeCurrency: target.nativeCurrency,
          rpcUrls: target.rpcUrls.filter(url => url.startsWith('https://')),
          blockExplorerUrls: ['https://sepolia.etherscan.io']
        }]
      })
    } else if (error?.code === 4001) {
      throw new Error('已取消切换到 Sepolia 测试网')
    } else {
      throw new Error('请在钱包中切换到 Sepolia 测试网后再发行')
    }
  }

  const after = await ethereum.request({ method: 'eth_chainId' })
  if (String(after).toLowerCase() !== target.chainIdHex) {
    throw new Error('钱包仍未连接到 Sepolia 测试网')
  }
  return target
}

function walletError(error, fallback) {
  if (error?.code === 4001 || error?.code === 'ACTION_REJECTED') return '用户取消了钱包签名'
  if (error?.shortMessage) return error.shortMessage
  if (error?.message) return error.message
  return fallback
}

export async function deployAndMintRwaToken(formInput) {
  const checked = validateIssuanceForm(formInput)
  if (!checked.ok) {
    const first = Object.values(checked.errors)[0]
    throw new Error(first || '发行参数不完整')
  }

  const form = checked.value
  const network = await ensureNetwork('sepolia')
  const { signer, address } = await connectInjectedWallet()
  const supply = parseTokenAmount(form.totalSupply, form.decimals)

  let contract
  try {
    const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer)
    contract = await factory.deploy(
      form.tokenName,
      form.symbol,
      form.decimals,
      supply,
      getAddress(form.recipient),
      form.projectName,
      form.description,
      form.assetType,
      form.underlyingAsset
    )
  } catch (error) {
    throw new Error(walletError(error, '部署交易未能提交'))
  }

  const tx = contract.deploymentTransaction()
  if (!tx?.hash) throw new Error('钱包未返回部署交易哈希')

  const receipt = await tx.wait()
  if (!receipt || receipt.status !== 1) {
    throw new Error('部署交易失败，未完成铸造。交易哈希：' + tx.hash)
  }

  const contractAddress = await contract.getAddress()
  const [onchainName, onchainSymbol, onchainDecimals, onchainSupply, recipientBalance] = await Promise.all([
    contract.name(),
    contract.symbol(),
    contract.decimals(),
    contract.totalSupply(),
    contract.balanceOf(getAddress(form.recipient))
  ])

  if (onchainName !== form.tokenName || onchainSymbol !== form.symbol) {
    throw new Error('链上代币名称或符号与提交参数不一致')
  }
  if (Number(onchainDecimals) !== form.decimals) {
    throw new Error('链上小数位数与提交参数不一致')
  }
  if (onchainSupply !== supply || recipientBalance !== supply) {
    throw new Error('链上铸造数量与提交参数不一致')
  }

  return {
    form,
    ownerAddress: address.toLowerCase(),
    contractAddress: contractAddress.toLowerCase(),
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    network: network.id,
    chainId: network.chainId,
    explorerTxUrl: network.explorerTx(receipt.hash),
    explorerAddressUrl: network.explorerAddress(contractAddress)
  }
}

export async function mintAdditionalRwaTokens({ contractAddress, recipient, amount, decimals }) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(contractAddress || '')) throw new Error('合约地址无效')
  if (!/^0x[0-9a-fA-F]{40}$/.test(recipient || '')) throw new Error('接收地址无效')
  const supply = parseTokenAmount(amount, decimals)
  await ensureNetwork('sepolia')
  const { signer } = await connectInjectedWallet()
  const contract = new Contract(getAddress(contractAddress), artifact.abi, signer)

  let tx
  try {
    tx = await contract.mint(getAddress(recipient), supply)
  } catch (error) {
    throw new Error(walletError(error, '追加铸造未能提交'))
  }

  const receipt = await tx.wait()
  if (!receipt || receipt.status !== 1) {
    throw new Error('追加铸造交易失败。交易哈希：' + tx.hash)
  }

  return {
    txHash: receipt.hash,
    contractAddress: contractAddress.toLowerCase(),
    explorerTxUrl: getNetwork('sepolia').explorerTx(receipt.hash)
  }
}

export { artifact as rwaTokenArtifact }
