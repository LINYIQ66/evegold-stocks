import React from 'react';
import { Link } from 'react-router-dom';

export default function LegalDraftLinks({ language = 'zh' }) {
  const [privacy,terms]=({zh:['隐私政策','网站使用条款'],id:['Privasi','Ketentuan'],vi:['Quyền riêng tư','Điều khoản'],th:['ความเป็นส่วนตัว','ข้อกำหนด']})[language]||['Privacy','Terms']
  return (
    <nav aria-label={privacy+' · '+terms} className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <Link to="/Privacy" className="font-semibold underline underline-offset-4 hover:opacity-75">{privacy}</Link>
      <Link to="/Terms" className="font-semibold underline underline-offset-4 hover:opacity-75">{terms}</Link>
    </nav>
  );
}