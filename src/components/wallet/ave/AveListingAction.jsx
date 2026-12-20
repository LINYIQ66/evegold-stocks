import { useUi } from '@/components/common/LanguageProvider';
import React from 'react';
import { Link } from 'react-router-dom';

const LABELS = { pending: '审核中', rejected: '未通过', disabled: '暂停交易' };

export default function AveListingAction({ status, busy, onRequest }) {
  const ui = useUi();
  if (status === 'approved') return <Link to="/Trading#crypto-swap" className="text-xs font-semibold text-primary underline">{ui("去交易")}</Link>;
  if (LABELS[status]) return <span className="text-xs text-muted-foreground">{LABELS[status]}</span>;
  return (
    <button type="button" disabled={busy} onClick={onRequest} className="text-xs font-semibold text-primary underline disabled:opacity-50">
      {busy ? ui("提交中…") : ui("申请上架")}
    </button>
  );
}