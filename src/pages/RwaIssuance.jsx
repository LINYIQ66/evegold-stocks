import { useUi } from '@/components/common/LanguageProvider';
import React, { useEffect, useMemo, useState } from 'react'
import WalletPicker from '@/components/account/WalletPicker'
import { Link } from 'react-router-dom'
import { canAccessPage } from '@/lib/accessControl'
import { User } from '@/entities/all'
import { base44 } from '@/api/base44Client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  RWA_ASSET_TYPES, getNetwork, isTxHash,
  issuanceRecordFromReceipt,
  validateIssuanceForm
} from '../../base44/shared/rwaIssuance.js'
import {
  connectInjectedWallet,
  deployAndMintRwaToken,
  ensureNetwork,
  mintAdditionalRwaTokens
} from '@/lib/rwa/wallet'
import { Coins, Loader2, ShieldAlert, Wallet } from 'lucide-react'

const EMPTY_FORM = {
  projectName: '',
  tokenName: '',
  symbol: '',
  description: '',
  assetType: 'gold_precious_metals',
  underlyingAsset: '',
  totalSupply: '1000000',
  decimals: 18,
  recipient: '',
  network: 'sepolia'
}

function firstRecords(result) {
  if (Array.isArray(result)) return result
  if (Array.isArray(result?.items)) return result.items
  return []
}

export default function RwaIssuance() {
  const ui = useUi();
  const [user, setUser] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [provider, setProvider] = useState(null)
  const [walletAddress, setWalletAddress] = useState('')
  const [chainId, setChainId] = useState(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [records, setRecords] = useState([])
  const [recordsError, setRecordsError] = useState('')
  const canIssue = Boolean(user?.email && canAccessPage(user.role, 'RwaIssuance') && user.account_status !== 'suspended' && user.wallet_address && user.wallet_bound_at)
  const [mintDrafts, setMintDrafts] = useState({})

  const assetLabel = useMemo(
    () => Object.fromEntries(RWA_ASSET_TYPES.map(item => [item.id, item.label])),
    []
  )

  const loadRecords = async (email) => {
    try {
      if (!email) return
      const rows = await base44.entities.RwaIssuance.filter({ user_email: email }, '-created_date', 50)
      setRecords(firstRecords(rows))
      setRecordsError('')
    } catch {
      setRecords([])
      setRecordsError('发行记录暂时无法读取。链上交易不受影响，确认 Base44 已同步 RwaIssuance 实体后可刷新。')
    }
  }

  useEffect(() => {
    User.me().then(current => {
      setUser(current)
      if (!current?.email) return
      loadRecords(current.email)
      try {
        const pending = JSON.parse(sessionStorage.getItem('rwa:' + current.id))
        if (isTxHash(pending?.txHash)) setResult(pending)
      } catch { /* storage may be unavailable */ }
    }).catch(() => {
      setUser(null)

    })
  }, [])

  const updateField = (key, value) => {
    setForm(current => {
      const next = { ...current, [key]: value }
      if (key === 'projectName' && !current.tokenName) next.tokenName = value
      return next
    })
  }

  useEffect(() => {
    if (!provider?.on || !provider?.removeListener) return
    const disconnect = () => {
      setProvider(null)
      setWalletAddress('')
      setChainId(null)
      setNotice(ui("钱包状态已变更，请重新连接。"))
    }
    const events = ['accountsChanged', 'chainChanged', 'disconnect']
    events.forEach(name => provider.on(name, disconnect))
    return () => events.forEach(name => provider.removeListener(name, disconnect))
  }, [provider])

  const connectWallet = async selected => {
    setProvider(null)
    setWalletAddress('')
    setChainId(null)
    setError('')
    setNotice('')
    setBusy('connect')
    try {
      await ensureNetwork(selected, 'sepolia')
      const connected = await connectInjectedWallet(selected)
      if (connected.chainId !== 11155111) throw new Error('请切换到 Sepolia 测试网')
      if (user?.wallet_address && connected.address.toLowerCase() !== user.wallet_address.toLowerCase()) throw new Error('请切换至已绑定的钱包')
      setProvider(selected)
      setWalletAddress(connected.address)
      setChainId(connected.chainId)
      setForm(current => current.recipient ? current : { ...current, recipient: connected.address })
      setNotice(ui("钱包已连接，当前网络为 Sepolia 测试网。"))
    } catch (err) {
      setError(err.message || ui("连接钱包失败"))
    } finally {
      setBusy('')
    }
  }

  const remember = receipt => {
    setResult(receipt)
    try {
      if (receipt && !receipt.verified) sessionStorage.setItem('rwa:' + user.id, JSON.stringify(receipt))
      else sessionStorage.removeItem('rwa:' + user.id)
    } catch { /* the transaction hash stays visible */ }
  }

  const persistRecord = async receipt => {
    setBusy('verify')
    setError('')
    try {
      const payload = issuanceRecordFromReceipt({ ...receipt.form, userEmail: user.email }, receipt)
      const saved = await base44.functions.invoke('recordRwaIssuance', payload)
      if (!saved?.data?.success || !saved.data.record) throw new Error(saved?.data?.error || '服务端核验未完成')
      remember({ ...receipt, verified: true })
      setNotice(ui("Sepolia 铸造回执已核验，记录已保存。"))
      await loadRecords(user.email)
    } catch (err) {
      setError(err?.response?.data?.error || err.message || ui("请重试核验，请勿再次部署。"))
    } finally { setBusy('') }
  }

  const submitIssuance = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (busy || (result && !result.verified)) return
    setResult(null)
    const checked = validateIssuanceForm(form)
    setErrors(checked.errors)
    if (!checked.ok) {
      setError(ui("请先完整填写项目信息和合约参数。"))
      return
    }
    if (!provider || !canIssue) {
      setError(canIssue ? ui("请先连接已绑定的钱包。") : ui("请先登录并在账户页绑定钱包。"))
      return
    }

    setBusy('mint')
    try {
      const receipt = await deployAndMintRwaToken(checked.value, user.wallet_address, remember, provider)
      setWalletAddress(receipt.ownerAddress)
      setChainId(receipt.chainId)
      await persistRecord(receipt)
    } catch (err) {
      setError(err.message || ui("发行失败，未记为成功。"))
    } finally {
      setBusy('')
    }
  }

  const mintMore = async (record) => {
    const draft = mintDrafts[record.id] || { amount: '', recipient: record.recipient_address }
    setError('')
    setNotice('')
    setBusy('more-' + record.id)
    try {
      if (!canIssue || user.wallet_address !== record.owner_address || record.network !== 'sepolia' || record.status !== 'minted') throw new Error('请核对发行记录和绑定地址')
      const minted = await mintAdditionalRwaTokens({
        ethereum: provider,
        boundAddress: user.wallet_address,
        contractAddress: record.contract_address,
        recipient: draft.recipient || record.recipient_address,
        amount: draft.amount,
        decimals: Number(record.decimals)
      })
      setNotice(`追加铸造已确认：${minted.txHash}`)
    } catch (err) {
      setError(err.message || ui("追加铸造失败"))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs tracking-widest text-slate-500">CRYPTO · ETHEREUM RWA</p>
            <h1 className="text-3xl font-bold text-slate-900 mt-1">{ui("以太坊 RWA 发币")}</h1>
            <p className="text-slate-600 mt-2 max-w-3xl">
              {ui("填写项目介绍并定义 ERC-20 合约参数后，由你连接的钱包在 Sepolia 测试网部署合约并铸造代币。 仅供测试，不代表真实资产权益。项目信息会永久公开，请勿填写隐私资料。")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge className="bg-amber-100 text-amber-900">{ui("默认网络：Sepolia")}</Badge>
            <Badge className="bg-slate-100 text-slate-800">{ui("不使用主网私钥")}</Badge>
            <Link to="/Trading" className="text-sm text-teal-800 underline self-center">{ui("返回交易中心")}</Link>
          </div>
        </div>

        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="p-4 text-sm text-amber-950 space-y-2">
            <p className="font-medium flex items-center gap-2"><ShieldAlert className="w-4 h-4" />{ui("使用前需要准备")}</p>
            <p>1. 先在账户页绑定钱包。手机用户请在钱包内打开本站，再连接已绑定的钱包。</p>
            <p>2. 钱包切换到 Sepolia，并准备少量 Sepolia ETH 支付 gas。可从公共水龙头领取测试币。</p>
            <p>3. 本应用不会代持私钥，也不会在缺少签名时伪造成功。没有钱包或用户拒绝签名时，发行会失败。</p>
          </CardContent>
        </Card>

        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 shadow-lg border-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Coins className="w-5 h-5" />{ui("定义合约并铸造")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={submitIssuance}>
                <div className="grid md:grid-cols-2 gap-4">
                  <Field label={ui("项目名称")} error={errors.projectName}>
                    <Input value={form.projectName} onChange={e => updateField('projectName', e.target.value)} placeholder={ui("例如：新加坡仓储黄金 2026")} />
                  </Field>
                  <Field label={ui("代币名称")} error={errors.tokenName}>
                    <Input value={form.tokenName} onChange={e => updateField('tokenName', e.target.value)} placeholder={ui("写入合约的 name")} />
                  </Field>
                  <Field label={ui("代币符号")} error={errors.symbol}>
                    <Input value={form.symbol} onChange={e => updateField('symbol', e.target.value.toUpperCase())} placeholder={ui("例如 SGGOLD")} />
                  </Field>
                  <Field label={ui("资产类型")} error={errors.assetType}>
                    <select
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                      value={form.assetType}
                      onChange={e => updateField('assetType', e.target.value)}
                    >
                      {RWA_ASSET_TYPES.map(item => (
                        <option key={item.id} value={item.id}>{item.label}</option>
                      ))}
                    </select>
                  </Field>
                </div>

                <Field label={ui("项目介绍")} error={errors.description}>
                  <Textarea
                    rows={4}
                    value={form.description}
                    onChange={e => updateField('description', e.target.value)}
                    placeholder={ui("介绍项目背景、托管安排、兑付方式或其他需要写进合约的说明。")}
                  />
                </Field>

                <Field label={ui("底层资产详情")} error={errors.underlyingAsset}>
                  <Textarea
                    rows={3}
                    value={form.underlyingAsset}
                    onChange={e => updateField('underlyingAsset', e.target.value)}
                    placeholder={ui("例如：LBMA 金库编号、仓库地址、房产坐落、基金名称与托管人、国债 CUSIP 等。")}
                  />
                </Field>

                <div className="grid md:grid-cols-3 gap-4">
                  <Field label={ui("铸造数量")} error={errors.totalSupply}>
                    <Input value={form.totalSupply} onChange={e => updateField('totalSupply', e.target.value)} />
                  </Field>
                  <Field label={ui("小数位数")} error={errors.decimals}>
                    <Input type="number" min="0" max="18" value={form.decimals} onChange={e => updateField('decimals', Number(e.target.value))} />
                  </Field>
                  <Field label={ui("接收地址")} error={errors.recipient}>
                    <Input value={form.recipient} onChange={e => updateField('recipient', e.target.value)} placeholder="0x..." />
                  </Field>
                </div>

                <div className="rounded-lg border bg-slate-50 p-3 text-sm text-slate-600 space-y-1">
                  <p>{ui("合约：RwaToken（ERC-20）。构造函数写入项目介绍、资产类型和底层资产，并向接收地址铸造初始供应量。")}</p>
                  <p>{ui("发行后合约所有者仍可追加铸造。网络固定为 Sepolia（chainId 11155111），不会默认发到以太坊主网。")}</p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <WalletPicker page={canIssue ? 'RwaIssuance' : 'Account'} onSelect={connectWallet}>
                    <Button type="button" variant="outline" disabled={!!busy} className="gap-2">
                      {busy === 'connect' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
                      {provider ? ui("切换钱包") : ui("连接钱包")}
                    </Button>
                  </WalletPicker>
                  <Button type="submit" disabled={!!busy || !provider || !canIssue || Boolean(result && !result.verified)} className="gap-2 bg-slate-900 hover:bg-teal-800">
                    {busy === 'mint' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Coins className="w-4 h-4" />}
                    {ui("部署合约并铸造")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle>{ui("钱包状态")}</CardTitle></CardHeader>
              <CardContent className="text-sm space-y-2">
                <p>{ui("地址：")}{walletAddress || ui("未连接")}</p>
                <p>{ui("Chain ID：")}{chainId ?? '—'}</p>
                <p>{ui("登录账户：")}{user?.email || ui("未登录")}</p>
                <p className="text-slate-500">{canIssue ? ui("使用已绑定的钱包签名") : <Link className="underline" to="/Account">{ui("请先到账户页绑定钱包")}</Link>}</p>
              </CardContent>
            </Card>

            {notice && <p role="status" className="text-sm text-teal-800 bg-teal-50 border border-teal-100 rounded-lg p-3">{notice}</p>}
            {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg p-3">{error}</p>}

            {result && (
              <Card className="border-teal-200">
                <CardHeader><CardTitle>{ui("链上结果")}</CardTitle></CardHeader>
                <CardContent className="text-sm space-y-2 break-all">
                  <p>{result.verified ? ui("已铸造 · 核验通过") : ui("已提交 · 等待核验，请勿重复部署")}</p>
                  <p>{ui("合约：")}{result.contractAddress}</p>
                  <p>{ui("交易：")}{result.txHash}</p>
                  <a className="text-teal-800 underline" href={getNetwork('sepolia').explorerTx(result.txHash)} target="_blank" rel="noreferrer">{ui("查看交易")}</a>
                  {!result.verified && <div className="flex flex-wrap gap-2">
                    <Button type="button" disabled={!!busy || !canIssue} onClick={() => persistRecord(result)}>{ui("重试核验，不重新部署")}</Button>
                    <Button type="button" variant="outline" disabled={!!busy} onClick={() => {
                      if (window.confirm(ui("请先在区块浏览器确认交易已失败。清除后不可恢复此核验提示，确认清除？"))) remember(null)
                    }}>{ui("清除提示")}</Button>
                  </div>}
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        <Card>
          <CardHeader><CardTitle>{ui("已发行项目")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {recordsError && <p className="text-sm text-amber-800">{recordsError}</p>}
            {!recordsError && !records.length && <p className="text-sm text-slate-500">{ui("还没有发行记录。完成一次真实铸造后，项目信息、合约地址和交易哈希会显示在这里。")}</p>}
            {records.map(record => (
              <div key={record.id || record.tx_hash} className="rounded-lg border p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{record.project_name} · {record.symbol}</p>
                    <p className="text-xs text-slate-500">{assetLabel[record.asset_type] || record.asset_type} · {record.network} · {record.status}</p>
                  </div>
                  {record.explorer_address_url && <a className="text-sm text-teal-800 underline" href={record.explorer_address_url} target="_blank" rel="noreferrer">{ui("浏览器查看")}</a>}
                </div>
                <p className="text-sm text-slate-600">{record.description}</p>
                <p className="text-xs break-all text-slate-500">{ui("合约")} {record.contract_address || '—'} {ui("· 交易")} {record.tx_hash || '—'}</p>
                {canIssue && record.status === 'minted' && record.owner_address === user.wallet_address && record.contract_address && (
                  <div className="grid md:grid-cols-3 gap-2 pt-2">
                    <Input
                      placeholder={ui("追加数量")}
                      value={mintDrafts[record.id]?.amount || ''}
                      onChange={e => setMintDrafts(current => ({ ...current, [record.id]: { ...(current[record.id] || {}), amount: e.target.value } }))}
                    />
                    <Input
                      placeholder={ui("接收地址")}
                      value={mintDrafts[record.id]?.recipient ?? record.recipient_address ?? ''}
                      onChange={e => setMintDrafts(current => ({ ...current, [record.id]: { ...(current[record.id] || {}), recipient: e.target.value } }))}
                    />
                    <Button type="button" variant="outline" disabled={!!busy || !provider} onClick={() => mintMore(record)}>
                      {busy === 'more-' + record.id ? ui("等待钱包确认…") : ui("追加铸造")}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Field({ label, error, children }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}
