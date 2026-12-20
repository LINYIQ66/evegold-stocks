import { useUi } from '@/components/common/LanguageProvider';
import {positions} from '../../../base44/shared/statement.js';
import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Users, Search, Crown, User } from "lucide-react";
import { format } from "date-fns";
import { motion } from "framer-motion";
import SendPasswordReset from "@/components/admin/SendPasswordReset";

export default function UserManagement({ users, isLoading }) {
  const ui = useUi();
  const [searchTerm, setSearchTerm] = useState("");

  const filteredUsers = users.filter(user => 
    user.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.email?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getKYCStatusColor = (status) => {
    switch (status) {
      case "approved":
        return "bg-green-100 text-green-800";
      case "pending":
        return "bg-yellow-100 text-yellow-800";
      case "rejected":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getRoleColor = (role) => {
    switch (role) {
      case "admin":
        return "bg-purple-100 text-purple-800";
      case "user":
        return "bg-blue-100 text-blue-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };



  if (isLoading) {
    return (
      <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
        <CardContent className="p-6">
          <div className="animate-pulse space-y-4">
            {Array(5).fill(0).map((_, index) => (
              <div key={index} className="h-16 bg-slate-200 rounded"></div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
      <CardHeader>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <CardTitle className="flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            {ui("User Management (")}{filteredUsers.length})
          </CardTitle>
          
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
            <Input
              placeholder={ui("Search users...")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 w-64"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead>{ui("User")}</TableHead>
                <TableHead>{ui("Role")}</TableHead>
                <TableHead>{ui("KYC Status")}</TableHead>
                <TableHead>{ui("持仓种类")}</TableHead>
                <TableHead>{ui("Registration Date")}</TableHead>
                <TableHead>{ui("Last Active")}</TableHead>
                <TableHead>{ui("密码")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.map((user, index) => (
                <motion.tr
                  key={user.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: index * 0.02 }}
                  className="hover:bg-slate-50 transition-colors"
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-gradient-to-r from-blue-600 to-indigo-600 rounded-full flex items-center justify-center">
                        <span className="text-white font-semibold text-sm">
                          {user.full_name?.[0]?.toUpperCase() || 'U'}
                        </span>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900">{user.full_name}</p>
                        <p className="text-sm text-slate-600">{user.email}</p>
                      </div>
                    </div>
                  </TableCell>
                  
                  <TableCell>
                    <Badge className={`${getRoleColor(user.role)} border flex items-center gap-1 w-fit`}>
                      {user.role === 'admin' ? (
                        <Crown className="w-3 h-3" />
                      ) : (
                        <User className="w-3 h-3" />
                      )}
                      {user.role || ui("user")}
                    </Badge>
                  </TableCell>
                  
                  <TableCell>
                    <Badge className={`${getKYCStatusColor(user.kyc_status)} border capitalize`}>
                      {ui.status(user.kyc_status || 'not_started')}
                    </Badge>
                  </TableCell>
                  
                  <TableCell className="font-semibold">
                    {positions(user).length}
                  </TableCell>
                  
                  <TableCell className="font-mono text-sm">
                    {ui.date(user.created_date,true)}
                  </TableCell>
                  
                  <TableCell className="font-mono text-sm text-slate-600">
                    {format(new Date(user.updated_date || user.created_date), 'MMM d, HH:mm')}
                  </TableCell>

                  <TableCell>
                    <SendPasswordReset email={user.email} />
                  </TableCell>
                </motion.tr>
              ))}
            </TableBody>
          </Table>
        </div>

        {filteredUsers.length === 0 && (
          <div className="text-center py-12">
            <Users className="w-12 h-12 text-slate-400 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-slate-900 mb-2">{ui("No Users Found")}</h3>
            <p className="text-slate-600">{ui("Try adjusting your search terms.")}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}