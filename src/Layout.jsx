import { useUi } from '@/components/common/LanguageProvider';
import {MobileNav,MobileHeader} from '@/components/common/MobileNav'
import '@/components/common/Finance.css';
import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { User } from "@/entities/all";
import {
  Home, 
  Wallet, 
  ArrowLeftRight, 
  Banknote, 
  UserCheck, 
  Settings,
  Shield,
  PiggyBank, 
  Package, 
  BookOpen,
  FileText,
  BarChart2,
  Code2,
  Building2,
  Globe2,
  Coins
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  SidebarProvider,

  useSidebar,
} from "@/components/ui/sidebar";
import { useLanguage } from "@/components/common/LanguageProvider";
import ChatbotWidget from "@/components/chatbot/ChatbotWidget";
import { canAccessPage } from "@/lib/accessControl";
import { MotionConfig } from "framer-motion";

import LanguageSwitcher from '@/components/common/LanguageSwitcher'

const SidebarMenuContent = ({ visibleNavItems, location, isGuest }) => {
  const { isMobile, setOpenMobile } = useSidebar();

  const handleMenuClick = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <SidebarMenu>
      {visibleNavItems.map((item) => (
        <SidebarMenuItem key={item.title}>
          <SidebarMenuButton 
            asChild 
            onClick={handleMenuClick}
            className={`transition-colors duration-150 rounded-lg h-12 md:h-9 ${
              isGuest && item.page === 'Account'
                ? 'bg-amber-100 text-slate-900 hover:bg-amber-200'
                : location.pathname.toLowerCase() === item.url.toLowerCase()
                  ? 'bg-gradient-to-r from-slate-950 to-teal-800 text-white shadow-sm hover:bg-teal-900 hover:text-white'
                  : 'text-slate-600 hover:bg-teal-50 hover:text-teal-900'
            }`}
          >
            <Link to={item.url} className="flex items-center gap-3 px-4 py-3">
              <item.icon className="w-5 h-5" />
              <span className={isGuest && item.page === 'Account' ? 'font-bold' : 'font-medium'}>{item.title}</span>
            </Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
};

const AppLayout = ({ children, page }) => {
  const ui = useUi();
  const location = useLocation();
  const [chatOpen,setChatOpen] = useState(false);
  const [user, setUser] = useState(null);
  const { t, current, copy } = useLanguage();

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const currentUser = await User.me();
        setUser(currentUser);
      } catch (e) {
        setUser(null);
      }
    };
    fetchUser();
  }, [location.pathname]);

  const navigationItems = [
    { title: t('sidebar.home'), url: createPageUrl("Home"), icon: Home, page: 'Home' },
    { title: t('sidebar.wallet'), url: createPageUrl("Wallet"), icon: Wallet, page: 'Wallet' },
    { title: t('sidebar.trading'), url: createPageUrl("Trading"), icon: ArrowLeftRight, page: 'Trading' },
    { title: copy('私人市场','Private Markets','Pasar privat','Thị trường tư nhân','ตลาดเอกชน'), url:'/PrivateMarkets', icon:Globe2, page:'PrivateMarkets' },
    { title: t('sidebar.rwa_issuance'), url: createPageUrl("RwaIssuance"), icon: Coins, page: 'RwaIssuance' },
    { title: t('sidebar.physical'), url: createPageUrl("Physical"), icon: Package, page: 'Physical' },
    { title: t('sidebar.loan'), url: createPageUrl("Lending"), icon: Banknote, page: 'Lending' },
    { title: t('sidebar.us_stocks'), url: createPageUrl("USStocks"), icon: BarChart2, page: 'USStocks' },
    { title: t('sidebar.staking'), url: createPageUrl("Staking"), icon: PiggyBank, page: 'Staking' },
    { title: t('sidebar.account'), url: createPageUrl("Account"), icon: UserCheck, page: 'Account' },
    { title: t('sidebar.statement'), url: createPageUrl("DailyStatement"), icon: FileText, page: 'DailyStatement' },
    { title: t('sidebar.guide'), url: createPageUrl("Guide"), icon: BookOpen, page: 'Guide' },
    { title: t('sidebar.api_docs'), url: createPageUrl("ApiDocs"), icon: Code2, page: 'ApiDocs' },
    { title: t('sidebar.admin'), url: createPageUrl("Admin"), icon: Settings, page: 'Admin' },
    { title: copy('关于 EVE METAL','About EVE METAL','Tentang EVE METAL','Về EVE METAL','เกี่ยวกับ EVE METAL'), url: '/AboutUs', icon: Building2, page: 'AboutUs' },
  ];

  const visibleNavItems = navigationItems.filter(item => canAccessPage(user?.role, item.page));

  return (
    <SidebarProvider>
      <div className="eve-shell min-h-screen flex w-full bg-gradient-to-br from-slate-50 to-blue-50">
        <Sidebar menuTitle={copy('全部菜单','Menu')} closeLabel={copy('关闭','Close')} className="border-r border-slate-200/50 bg-white">
          <SidebarHeader className="border-b border-slate-200/50 p-4 bg-white">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl overflow-hidden shadow-lg">
                <img 
                  src="https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a0d6759fb_Screenshot2025-08-23105026.png" 
                  alt={ui("EVE FINANCE Logo")}
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <h2 className="font-bold text-xl bg-gradient-to-r from-slate-900 to-blue-900 bg-clip-text text-transparent">
                  EVE FINANCE
                </h2>
                <p className="text-xs text-slate-500 font-medium">{copy('贵金属与美股交易','Metals and US stocks','Logam dan saham AS','Kim loại và cổ phiếu Mỹ','โลหะมีค่าและหุ้นสหรัฐ')}</p>
              </div>
            </div>
          </SidebarHeader>
          
          <SidebarContent className="p-3 bg-white">
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenuContent visibleNavItems={visibleNavItems} location={location} isGuest={!user} />
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup className="mt-auto pt-4">
               <SidebarGroupLabel className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">
                 {current.label}
               </SidebarGroupLabel>
               <SidebarGroupContent className="px-3">
                 <LanguageSwitcher />
               </SidebarGroupContent>
            </SidebarGroup>
            
            {user && (
              <SidebarGroup className="mt-4">
                <SidebarGroupLabel className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">
                  {t('sidebar.security')}
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <div className="px-4 py-3 space-y-3">
                    <div className="flex items-center gap-3 text-sm">
                      <Shield className="w-4 h-4 text-green-500" />
                      <span className="text-slate-600">{t('sidebar.bank_grade_security')}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {t('sidebar.security_desc')}
                    </div>
                  </div>
                </SidebarGroupContent>
              </SidebarGroup>
            )}
          </SidebarContent>

          {user && (
            <SidebarFooter className="border-t border-slate-200/50 p-4 bg-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 gradient-navy rounded-full flex items-center justify-center">
                  <span className="text-white font-semibold text-sm">{user.full_name?.[0]?.toUpperCase() || 'U'}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-900 text-sm truncate">{user.full_name || copy('访客','Guest','Tamu','Khách','ผู้เยี่ยมชม')}</p>
                  <p className="text-xs text-slate-500 truncate">{user.kyc_status === 'approved' ? copy('已认证账户','Verified account','Akun terverifikasi','Đã xác minh','ยืนยันแล้ว') : copy('未认证','Unverified','Belum terverifikasi','Chưa xác minh','ยังไม่ยืนยัน')}</p>
                  {user.wallet_address && (
                    <p className="text-xs font-mono text-slate-500 truncate" title={user.wallet_address}>{user.wallet_address}</p>
                  )}
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200/50 text-center">
                <p className="text-xs text-slate-400">{ui("© 2004 EVE FINANCE.")} {copy('保留所有权利。','All rights reserved.','Hak cipta dilindungi.','Bảo lưu mọi quyền.','สงวนลิขสิทธิ์')}</p>
              </div>
            </SidebarFooter>
          )}
        </Sidebar>

        <main className="flex-1 min-w-0 flex flex-col">
          <MobileHeader user={user} onSupport={()=>setChatOpen(true)}/>

          <div className="eve-page flex-1 overflow-auto" data-page={page}>
            <MotionConfig reducedMotion="user">{children}</MotionConfig>
          </div>
        </main>
        <MobileNav items={visibleNavItems} user={user} page={page}/>
        <ChatbotWidget isOpen={chatOpen} setIsOpen={setChatOpen}/>
      </div>
    </SidebarProvider>
  );
}


export default function Layout({ children, currentPageName }) {
    return (
            <AppLayout page={currentPageName}>
                {children}
            </AppLayout>
    );
}