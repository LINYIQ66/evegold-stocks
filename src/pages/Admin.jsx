import {MemberAdmin} from '@/components/member/MemberHub'
import { useUi } from '@/components/common/LanguageProvider';
import { useLanguage } from '@/components/common/LanguageProvider'
import {Link as MarketLink} from 'react-router-dom'
import { walletOperation } from '@/lib/walletOperation';
import React, { useState, useEffect } from "react";
import { User, Transaction, Loan, AuditLog, FundRequest, SystemSetting, PhysicalProduct, PhysicalRedemption, SupportTicket } from "@/entities/all"; // Added SupportTicket
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Settings, Users, FileText, TrendingUp, AlertTriangle, Landmark, DollarSign, Package, Truck, MessageSquare, Coins } from "lucide-react";
import ListedTokensAdmin from "@/components/admin/listing/ListedTokensAdmin"; // Added MessageSquare
import { motion } from "framer-motion";
import { createPageUrl } from '@/utils';

import KYCReview from "../components/admin/KYCReview";
import TransactionLogs from "../components/admin/TransactionLogs";
import UserManagement from "../components/admin/UserManagement";
import FundRequests from "../components/admin/FundRequests";
import PaymentSettings from "../components/admin/PaymentSettings";
import FundManagement from "../components/admin/FundManagement";
import StatementGenerator from "../components/admin/StatementGenerator";
import PhysicalInventory from "../components/admin/PhysicalInventory";
import DeliveryRequests from "../components/admin/DeliveryRequests";
import SupportTicketReview from "../components/admin/SupportTicketReview";
import AnalyticsReport from "../components/admin/AnalyticsReport";
import RecruitmentApplications from '@/components/admin/RecruitmentApplications';
import ComputeInquiries from '@/components/admin/ComputeInquiries';

export default function Admin() {
  const ui = useUi();
  const {copy}=useLanguage()
  const [adminUser, setAdminUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loans, setLoans] = useState([]);
  const [fundRequests, setFundRequests] = useState([]);
  const [systemSettings, setSystemSettings] = useState({});
  const [physicalProducts, setPhysicalProducts] = useState([]);
  const [physicalRedemptions, setPhysicalRedemptions] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]); // New state
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const checkAdmin = async () => {
        try {
            const currentUser = await User.me();
            if (currentUser.role !== 'admin') {
                window.location.href = createPageUrl('Home');
            } else {
                setAdminUser(currentUser);
                loadAdminData();
            }
        } catch (e) {
            window.location.href = createPageUrl('Home');
        }
    };
    checkAdmin();
  }, []);

  const loadAllUsers = async () => {
    const users = new Map();
    for (let offset = 0; ; offset += 100) {
      const rows = await User.list('-created_date', 100, offset);
      const previous = users.size;
      for (const row of rows) users.set(row.id, row);
      if (rows.length < 100) return [...users.values()];
      if (users.size === previous) throw new Error('无法加载下一页用户');
    }
  };

  const loadAdminData = async () => {
    setIsLoading(true);
    try {
      const [usersData, transactionsData, loansData, fundRequestsData, settingsData, productsData, redemptionsData, ticketsData] = await Promise.all([
        loadAllUsers(),
        Transaction.list("-created_date", 2000),
        Loan.list("-created_date", 100),
        FundRequest.list("-created_date", 100),
        SystemSetting.list(),
        PhysicalProduct.list("-created_date"),
        PhysicalRedemption.list("-created_date"),
        SupportTicket.list("-created_date"), // Fetch tickets
      ]);
      setUsers(usersData);
      setTransactions(transactionsData);
      setLoans(loansData);
      
      // Filter pending fund requests on the frontend
      const pendingFundRequests = fundRequestsData.filter(request => ['pending','processing','processing_review'].includes(request.status));
      setFundRequests(pendingFundRequests);
      
      const settingsMap = settingsData.reduce((acc, setting) => {
        acc[setting.setting_key] = setting.setting_value;
        return acc;
      }, {});
      setSystemSettings(settingsMap);
      setPhysicalProducts(productsData);
      setPhysicalRedemptions(redemptionsData);
      setSupportTickets(ticketsData); // Set state

    } catch (error) {
      console.error("Error loading admin data:", error);
    }
    setIsLoading(false);
  };
  
  const updateSystemSettings = async (key, value) => {
      try {
          const existingSetting = await SystemSetting.filter({ setting_key: key });
          if (existingSetting.length > 0) {
              await SystemSetting.update(existingSetting[0].id, { setting_value: value });
          } else {
              await SystemSetting.create({ setting_key: key, setting_value: value });
          }
          await AuditLog.create({
              admin_email: adminUser.email,
              action: `update_setting_${key}`,
              target_user_email: 'system',
              details: `Updated ${key} settings.`
          });
          loadAdminData();
          return { success: true };
      } catch (error) {
          console.error("Error updating system settings:", error);
          return { success: false, error: error.message };
      }
  };

  const updateKYCStatus = async (userId, status, notes = "", riskTags = [], version) => {
    try {
      const targetUser = users.find(u => u.id === userId);
      if (!targetUser) return { success: false, error: "User not found" };

      await walletOperation('reviewKyc', { id: userId, status, notes, riskTags, version });
      
      await AuditLog.create({
          admin_email: adminUser.email,
          action: `${status}_kyc`,
          target_user_email: targetUser.email,
          details: `Status set to ${status}. Notes: ${notes}`
      });

      await walletOperation('notifyKyc',{id:userId});

      loadAdminData();
      return { success: true };
    } catch (error) {
      console.error("Error updating KYC status:", error);
      return { success: false, error: error.message };
    }
  };
  
  const submitFunding = async (action,payload) => {
    try {
      const receipt = await walletOperation(action,payload)
      void loadAdminData()
      return receipt
    } catch (error) {
      const review=error.review!==false
      return {success:false,review,error:review?'结果待核对，请查询余额和流水，勿重复提交。':error.message,
        reference:error.reference || (payload.requestId?'adj:'+payload.requestId:payload.id)}
    }
  }
  const updateFundRequestStatus = (id,status,notes='',extra={}) => submitFunding('review',{...extra,id,status,notes})
  const adjust = action => payload => submitFunding(action,payload)
  const addFundsToUser = adjust('credit');
  const deductFundsFromUser = adjust('debit');

  const handleProductUpdate = async (productData) => {
    try {
        if (productData.id) { // Update existing
            await PhysicalProduct.update(productData.id, productData);
        } else { // Create new
            await PhysicalProduct.create(productData);
        }
        loadAdminData();
        return { success: true };
    } catch (error) {
        console.error("Error updating product:", error);
        return { success: false, error: error.message };
    }
  };

  const handleProductDelete = async (productId) => {
      try {
          await PhysicalProduct.delete(productId);
          loadAdminData();
          return { success: true };
      } catch (error)
      {
          console.error("Error deleting product:", error);
          return { success: false, error: error.message };
      }
  };
  
  const handleRedemptionStatusUpdate = async (redemptionId, status, trackingNumber) => {
    try {
        await PhysicalRedemption.update(redemptionId, { status, tracking_number: trackingNumber });
        loadAdminData();
        return { success: true };
    } catch (error) {
        console.error("Error updating redemption status:", error);
        return { success: false, error: error.message };
    }
  };

  const handleTicketUpdate = async (ticketId, status, response) => {
    try {
        const ticket = supportTickets.find(t => t.id === ticketId);
        if (!ticket) return { success: false, error: "Ticket not found" };

        await SupportTicket.update(ticketId, { status, admin_response: response });

        // Optionally send an email notification to the user
        if (response && ticket.admin_response !== response) {
            await walletOperation('notifyTicket',{id:ticketId});
        }
        
        await AuditLog.create({
            admin_email: adminUser.email,
            action: `update_support_ticket`,
            target_user_email: ticket.user_email,
            details: `Ticket ID ${ticketId} status set to ${status}. Response: ${response || 'N/A'}`
        });

        loadAdminData();
        return { success: true };
    } catch (error) {
        console.error("Error updating ticket:", error);
        return { success: false, error: error.message };
    }
  };

  const metrics = (() => {
    const totalUsers = users.length;
    const pendingKYC = users.filter(u => u.kyc_status === "pending").length;
    const completed = transactions.filter(t => t.status === 'completed' && t.transaction_type !== 'eve_reward');
    const totalVolume = completed.reduce((sum, t) => sum + (t.amount_usd || 0), 0);
    const totalFees = completed.reduce((sum, t) => sum + (t.fee_usd || 0), 0);
    const activeLoans = loans.filter(l => l.status === "active").length;
    const pendingDeposits = fundRequests.length; // Already filtered to pending requests
    return { totalUsers, pendingKYC, totalVolume, totalFees, activeLoans, pendingDeposits };
  })();

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 p-6">
      <div className="max-w-7xl mx-auto">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-slate-900 to-blue-900 bg-clip-text text-transparent">{copy("管理后台","Admin Dashboard","Dasbor admin","Bảng quản trị","แผงผู้ดูแล")}</h1>
            <p className="text-slate-600 mt-2">{copy("监控和管理平台业务","Monitor and manage platform operations","Pantau dan kelola operasional","Theo dõi và quản lý hoạt động","ติดตามและจัดการระบบ")}</p>
            <MarketLink className="inline-flex px-4 py-2 mt-3 rounded-xl bg-teal-800 text-white" to="/PrivateMarkets?tab=review">{copy("项目与发布管理","Issuer admin","Pengelolaan proyek","Quản lý dự án","จัดการโครงการ")} →</MarketLink>
          </div>
          <div className="flex items-center gap-3">
            <Badge className="bg-blue-100 text-blue-800">{metrics.totalUsers} <span>{copy("用户","Users","Pengguna","Người dùng","ผู้ใช้")}</span></Badge>
            <Badge className="bg-green-100 text-green-800">${metrics.totalVolume.toFixed(0)} <span>{copy("成交额","Volume","Volume","Giá trị","มูลค่า")}</span></Badge>
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }} className="grid md:grid-cols-5 gap-6 mb-8">
          <Card className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-0 shadow-lg"><CardContent className="p-6"><div className="flex items-center justify-between"><div><p className="text-blue-100 mb-2">{copy("用户总数","Total Users","Total pengguna","Tổng người dùng","ผู้ใช้ทั้งหมด")}</p><p className="text-3xl font-bold">{metrics.totalUsers}</p></div><Users className="w-8 h-8 text-blue-200" /></div></CardContent></Card>
          <Card className="bg-gradient-to-r from-yellow-600 to-orange-600 text-white border-0 shadow-lg"><CardContent className="p-6"><div className="flex items-center justify-between"><div><p className="text-yellow-100 mb-2">{copy("待审核身份","Pending KYC","KYC tertunda","KYC chờ duyệt","รอยืนยันตัวตน")}</p><p className="text-3xl font-bold">{metrics.pendingKYC}</p></div><AlertTriangle className="w-8 h-8 text-yellow-200" /></div></CardContent></Card>
          <Card className="bg-gradient-to-r from-green-600 to-emerald-600 text-white border-0 shadow-lg"><CardContent className="p-6"><div className="flex items-center justify-between"><div><p className="text-green-100 mb-2">{copy("总成交额","Total Volume","Total transaksi","Tổng giá trị giao dịch","ยอดซื้อขายรวม")}</p><p className="text-2xl font-bold">${metrics.totalVolume.toFixed(0)}</p></div><TrendingUp className="w-8 h-8 text-green-200" /></div></CardContent></Card>
          <Card className="bg-gradient-to-r from-purple-600 to-violet-600 text-white border-0 shadow-lg"><CardContent className="p-6"><div className="flex items-center justify-between"><div><p className="text-purple-100 mb-2">{copy("手续费总额","Total Fees","Total biaya","Tổng phí","ค่าธรรมเนียมรวม")}</p><p className="text-2xl font-bold">${metrics.totalFees.toFixed(2)}</p></div><FileText className="w-8 h-8 text-purple-200" /></div></CardContent></Card>
          <Card className="bg-gradient-to-r from-red-600 to-pink-600 text-white border-0 shadow-lg"><CardContent className="p-6"><div className="flex items-center justify-between"><div><p className="text-red-100 mb-2">{copy("活跃贷款","Active Loans","Pinjaman aktif","Khoản vay đang hoạt động","สินเชื่อคงค้าง")}</p><p className="text-3xl font-bold">{metrics.activeLoans}</p></div><Settings className="w-8 h-8 text-red-200" /></div></CardContent></Card>
          <Card className="bg-gradient-to-r from-cyan-600 to-sky-600 text-white border-0 shadow-lg"><CardContent className="p-6"><div className="flex items-center justify-between"><div><p className="text-cyan-100 mb-2">{copy("待处理入金","Pending Deposits","Setoran tertunda","Tiền nạp chờ xử lý","รอฝากเงิน")}</p><p className="text-3xl font-bold">{metrics.pendingDeposits}</p></div><Landmark className="w-8 h-8 text-cyan-200" /></div></CardContent></Card>
        </motion.div>
        <Tabs defaultValue="kyc" className="space-y-8">
          <TabsList className="flex h-auto w-full flex-wrap bg-white shadow-lg">
            <TabsTrigger value="kyc" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><FileText className="w-4 h-4 mr-2" />{ui("KYC")}</TabsTrigger>
            <TabsTrigger value="funds" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><Landmark className="w-4 h-4 mr-2" />{copy("资金","Funds","Dana","Vốn","เงินทุน")}</TabsTrigger>
            <TabsTrigger value="tickets" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><MessageSquare className="w-4 h-4 mr-2" />{copy("客服工单","Tickets","Tiket","Yêu cầu","คำร้อง")}</TabsTrigger>
            <TabsTrigger value="deliveries" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><Truck className="w-4 h-4 mr-2" />{copy("配送","Deliveries","Pengiriman","Giao hàng","จัดส่ง")}</TabsTrigger>
            <TabsTrigger value="manage" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><DollarSign className="w-4 h-4 mr-2" />{copy("管理","Manage","Kelola","Quản lý","จัดการ")}</TabsTrigger>
            <TabsTrigger value="physical" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><Package className="w-4 h-4 mr-2" />{copy("库存","Inventory","Persediaan","Kho","สินค้าคงคลัง")}</TabsTrigger>
            <TabsTrigger value="activity" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><TrendingUp className="w-4 h-4 mr-2" />{copy("日志","Logs","Log","Nhật ký","บันทึก")}</TabsTrigger>
            <TabsTrigger value="reports" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><TrendingUp className="w-4 h-4 mr-2" />{copy("报表","Reports","Laporan","Báo cáo","รายงาน")}</TabsTrigger>
            <TabsTrigger value="statements" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><FileText className="w-4 h-4 mr-2" />{copy("账单审计","Statement audit","Audit laporan","Kiểm toán sao kê","ตรวจสอบรายการ")}</TabsTrigger>
            <TabsTrigger value="users" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><Users className="w-4 h-4 mr-2" />{copy("用户","Users","Pengguna","Người dùng","ผู้ใช้")}</TabsTrigger>
            <TabsTrigger value="system" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><Settings className="w-4 h-4 mr-2" />{copy("系统","System","Sistem","Hệ thống","ระบบ")}</TabsTrigger>
            <TabsTrigger value="recruitment" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><Users className="w-4 h-4 mr-2" />{copy("招聘申请","Job applications","Lamaran","Hồ sơ ứng tuyển","สมัครงาน")}</TabsTrigger>
            <TabsTrigger value="compute-inquiries" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><MessageSquare className="w-4 h-4 mr-2" />{copy("算力询价","Compute inquiries","Permintaan komputasi","Hỏi giá điện toán","สอบถามการประมวลผล")}</TabsTrigger>
            <TabsTrigger value="token-listing" className="data-[state=active]:bg-blue-600 data-[state=active]:text-white"><Coins className="w-4 h-4 mr-2" />{copy("代币上架","Token listings","Daftar token","Niêm yết token","รายการโทเคน")}</TabsTrigger>
          </TabsList>
          <TabsContent value="kyc"><KYCReview users={users.filter(u => u.kyc_status === "pending")} onUpdateKYC={updateKYCStatus} isLoading={isLoading} /></TabsContent>
          <TabsContent value="funds"><FundRequests requests={fundRequests} users={users} onUpdateRequest={updateFundRequestStatus} isLoading={isLoading} /></TabsContent>
          <TabsContent value="tickets"><SupportTicketReview tickets={supportTickets} onUpdate={handleTicketUpdate} isLoading={isLoading} /></TabsContent>
          <TabsContent value="deliveries"><DeliveryRequests redemptions={physicalRedemptions} onUpdateStatus={handleRedemptionStatusUpdate} isLoading={isLoading} /></TabsContent>
          <TabsContent value="manage"><FundManagement users={users} onAddFunds={addFundsToUser} onDeductFunds={deductFundsFromUser} isLoading={isLoading} /></TabsContent>
          <TabsContent value="physical"><PhysicalInventory products={physicalProducts} onUpdate={handleProductUpdate} onDelete={handleProductDelete} isLoading={isLoading} /></TabsContent>
          <TabsContent value="activity"><p className="mb-3 text-sm text-slate-600">{copy("此处为最近 2,000 条记录的快速预览。完整期间、资金和审计记录请在账单审计中按客户查询。","Latest 2,000 records. See Statement audit for full periods, funds and customer history.","2.000 data terakhir. Lihat audit laporan untuk riwayat tiap pelanggan.","2.000 bản ghi gần nhất. Xem kiểm toán sao kê để tra cứu đầy đủ theo khách hàng.","แสดง 2,000 รายการล่าสุด ดูข้อมูลครบตามลูกค้าในหน้าตรวจสอบรายการ")}</p><TransactionLogs transactions={transactions} isLoading={isLoading} /></TabsContent>
          <TabsContent value="reports"><AnalyticsReport /></TabsContent>
          <TabsContent value="statements"><StatementGenerator users={users} /></TabsContent>
          <TabsContent value="users"><UserManagement users={users} isLoading={isLoading} /></TabsContent>
          <TabsContent value="system"><MemberAdmin settings={systemSettings} save={updateSystemSettings}/><PaymentSettings settings={systemSettings} onUpdateSettings={updateSystemSettings} /></TabsContent>
          <TabsContent value="recruitment">{adminUser?.role === 'admin' && <RecruitmentApplications adminId={adminUser.id} />}</TabsContent>
          <TabsContent value="compute-inquiries">{adminUser?.role === 'admin' && <ComputeInquiries adminId={adminUser.id} />}</TabsContent>
          <TabsContent value="token-listing">{adminUser?.role === 'admin' && <ListedTokensAdmin />}</TabsContent>
        </Tabs>
      </div>
    </div>
  );
}