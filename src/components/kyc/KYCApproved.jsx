import { useUi } from '@/components/common/LanguageProvider';
import React from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { CheckCircle, Wallet, ArrowLeftRight, LogOut } from "lucide-react"; // Added LogOut icon
import { motion } from "framer-motion";

export default function KYCApproved({ onLogout }) {
  const ui = useUi();
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg text-center">
        <CardContent className="p-12">
          <CheckCircle className="w-20 h-20 text-green-500 mx-auto mb-6" />
          <h2 className="text-3xl font-bold text-slate-900 mb-4">{ui("You're Verified!")}</h2>
          <p className="text-xl text-slate-600 mb-8 max-w-lg mx-auto">
            {ui("Your account is fully approved. You can now access all features of the EVE FINANCE platform.")}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link to={createPageUrl("Trading")}>
              <Button size="lg" className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-lg px-8 py-4">
                <ArrowLeftRight className="w-5 h-5 mr-2" />
                {ui("Start Trading")}
              </Button>
            </Link>
            <Link to={createPageUrl("Wallet")}>
              <Button size="lg" variant="outline" className="text-lg px-8 py-4">
                <Wallet className="w-5 h-5 mr-2" />
                {ui("Go to Wallet")}
              </Button>
            </Link>
          </div>
          {/* Logout Button */}
          <div className="mt-8"> {/* Added margin top for separation */}
            <Button
              size="lg"
              variant="destructive" // A 'destructive' variant often suits logout actions
              onClick={onLogout}
              className="text-lg px-8 py-4"
            >
              <LogOut className="w-5 h-5 mr-2" />
              {ui("Log Out")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}