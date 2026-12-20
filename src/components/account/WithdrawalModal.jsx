import { useUi } from '@/components/common/LanguageProvider';

import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function WithdrawalModal({ isOpen, onClose, onSubmit, user }) {
  const ui = useUi();
  const [method, setMethod] = useState("bank_transfer");
  const [asset, setAsset] = useState("USD");
  const [amount, setAmount] = useState("");
  const [details, setDetails] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleMethodChange = (value) => {
    setMethod(value);
    setDetails({});
    if (value === 'crypto') {
      setAsset('USDT');
    } else {
      setAsset('USD');
    }
  };

  const handleAssetChange = (value) => {
    setAsset(value);
  }

  const handleDetailChange = (e) => {
    setDetails({ ...details, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    await onSubmit({
      method: method,
      asset: asset,
      amount: parseFloat(amount),
      user_destination_details: details
    });
    setIsSubmitting(false);
    onClose();
  };
  
  const currentBalance = user?.wallet_balances?.[asset.toLowerCase()] || 0;
  const isAmountInvalid = parseFloat(amount) > currentBalance || parseFloat(amount) <= 0;

  const validateForm = () => {
    if (!amount || isAmountInvalid) return false;
    if (method === 'bank_transfer') {
      return details.bankName && details.accountNumber && details.beneficiaryName && details.swiftCode;
    }
    if (method === 'crypto') {
      return details.walletAddress;
    }
    return false;
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{ui("Request Withdrawal")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          <div>
            <Label>{ui("Withdrawal Method")}</Label>
            <Select value={method} onValueChange={handleMethodChange}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="bank_transfer">{ui("Bank Transfer")}</SelectItem>
                <SelectItem value="crypto">{ui("Crypto (USDT)")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          <div>
            <Label>{ui("Asset")}</Label>
            {method === 'bank_transfer' ? (
                <Select value={asset} onValueChange={handleAssetChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">{ui("USD - US Dollar")}</SelectItem>
                    <SelectItem value="EUR">{ui("EUR - Euro")}</SelectItem>
                    <SelectItem value="GBP">{ui("GBP - British Pound")}</SelectItem>
                    <SelectItem value="AUD">{ui("AUD - Australian Dollar")}</SelectItem>
                    <SelectItem value="NZD">{ui("NZD - New Zealand Dollar")}</SelectItem>
                    <SelectItem value="CAD">{ui("CAD - Canadian Dollar")}</SelectItem>
                    <SelectItem value="AED">{ui("AED - UAE Dirham")}</SelectItem>
                    <SelectItem value="JPY">{ui("JPY - Japanese Yen")}</SelectItem>
                    <SelectItem value="HKD">{ui("HKD - Hong Kong Dollar")}</SelectItem>
                    <SelectItem value="TWD">{ui("TWD - New Taiwan Dollar")}</SelectItem>
                    <SelectItem value="SGD">{ui("SGD - Singapore Dollar")}</SelectItem>
                    <SelectItem value="CNH">{ui("CNH - Chinese Yuan")}</SelectItem>
                    <SelectItem value="VND">{ui("VND - Vietnamese Dong")}</SelectItem>
                    <SelectItem value="LAK">{ui("LAK - Lao Kip")}</SelectItem>
                    <SelectItem value="MYR">{ui("MYR - Malaysian Ringgit")}</SelectItem>
                    <SelectItem value="THB">{ui("THB - Thai Baht")}</SelectItem>
                    <SelectItem value="IDR">{ui("IDR - Indonesian Rupiah")}</SelectItem>
                  </SelectContent>
                </Select>
            ) : (
                <Input value="USDT" disabled />
            )}
          </div>

          <div>
            <div className="flex justify-between items-baseline mb-1">
                <Label htmlFor="amount">{ui("Amount to Withdraw")}</Label>
                <span className="text-sm text-slate-500">
                    {ui("Balance:")} {currentBalance.toFixed(2)} {asset}
                </span>
            </div>
            <Input id="amount" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required />
             {amount && isAmountInvalid && <p className="text-sm text-red-500 mt-1">{ui("Invalid amount or exceeds balance.")}</p>}
          </div>

          <div className="p-4 bg-slate-100 rounded-lg space-y-4">
            <h4 className="font-semibold">{ui("Destination Details")}</h4>
            {method === 'bank_transfer' && (
              <div className="space-y-3">
                <Input name="bankName" placeholder={ui("Bank Name")} onChange={handleDetailChange} required />
                <Input name="swiftCode" placeholder={ui("SWIFT/BIC Code (e.g., DBSSSGSG)")} onChange={handleDetailChange} required />
                <Input name="accountNumber" placeholder={ui("Account Number")} onChange={handleDetailChange} required />
                <Input name="beneficiaryName" placeholder={ui("Beneficiary Name")} onChange={handleDetailChange} required />
                <div className="text-xs text-slate-500 bg-blue-50 p-2 rounded">
                  <strong>{ui("Important:")}</strong> {ui("Ensure all details are accurate. International transfers may take 1-5 business days and incur bank fees.")}
                </div>
              </div>
            )}
            {method === 'crypto' && (
              <div className="space-y-2">
                 <Textarea name="walletAddress" placeholder={ui("USDT Wallet Address (e.g., ERC-20, TRC-20, Solana)")} onChange={handleDetailChange} required />
                 <p className="text-xs text-slate-500">{ui("Please ensure the address and network are correct. We are not liable for funds sent to wrong addresses.")}</p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{ui("Cancel")}</Button>
            <Button type="submit" disabled={isSubmitting || !validateForm()}>
              {isSubmitting ? ui("Submitting...") : ui("Submit Request")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
