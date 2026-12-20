import { useUi } from '@/components/common/LanguageProvider';
import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { User, CheckCircle, AlertTriangle } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

export default function KYCForm({ user, onSubmit, isLoading }) {
  const ui = useUi();
  const { register, handleSubmit, formState: { errors }, setValue, watch } = useForm({
    defaultValues: {
      full_name: user.kyc_full_name || user.full_name || '',
      email: user.email || '',
      date_of_birth: user.date_of_birth || '',
      nationality: user.nationality || '',
      contact_number: user.contact_number || '',
      residential_address: user.residential_address || '',
      occupation: user.occupation || '',
      source_of_funds: user.source_of_funds || ''
    }
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState(null);


  const handleFormSubmit = async (data) => {
    setIsSubmitting(true);
    setSubmitStatus(null);
    try {
      setSubmitStatus(await onSubmit(data));
    } catch {
      setSubmitStatus({success:false, error:"保存状态未确认，请刷新账户核对。"});
    } finally {
      setIsSubmitting(false);
    }
  };

  const sourceOfFunds = watch("source_of_funds");

  return (
    <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-slate-900">
          <User className="w-6 h-6 text-blue-600" />
          {ui("Personal Information")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onChange={() => setSubmitStatus(null)} onSubmit={handleSubmit(handleFormSubmit)} className="space-y-6">
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <Label htmlFor="full_name">{ui("Full Name (as per passport)")}</Label>
              <Input id="full_name" {...register("full_name", { required: ui("Full name is required") })} />
              {errors.full_name && <p className="text-red-500 text-sm mt-1">{errors.full_name.message}</p>}
            </div>
            <div>
              <Label htmlFor="email">{ui("Email Address")}</Label>
              <Input id="email" type="email" {...register("email")} disabled />
            </div>
            <div>
              <Label htmlFor="date_of_birth">{ui("Date of Birth")}</Label>
              <Input id="date_of_birth" type="date" {...register("date_of_birth", { required: ui("Date of birth is required") })} />
              {errors.date_of_birth && <p className="text-red-500 text-sm mt-1">{errors.date_of_birth.message}</p>}
            </div>
            <div>
              <Label htmlFor="nationality">{ui("Nationality")}</Label>
              <Input id="nationality" {...register("nationality", { required: ui("Nationality is required") })} />
              {errors.nationality && <p className="text-red-500 text-sm mt-1">{errors.nationality.message}</p>}
            </div>
            <div>
              <Label htmlFor="contact_number">{ui("Contact Number")}</Label>
              <Input id="contact_number" {...register("contact_number", { required: ui("Contact number is required") })} />
              {errors.contact_number && <p className="text-red-500 text-sm mt-1">{errors.contact_number.message}</p>}
            </div>
            <div>
              <Label htmlFor="occupation">{ui("Occupation")}</Label>
              <Input id="occupation" {...register("occupation", { required: ui("Occupation is required") })} />
              {errors.occupation && <p className="text-red-500 text-sm mt-1">{errors.occupation.message}</p>}
            </div>
          </div>
          <div>
            <Label htmlFor="residential_address">{ui("Residential Address")}</Label>
            <Input id="residential_address" {...register("residential_address", { required: ui("Address is required") })} />
            {errors.residential_address && <p className="text-red-500 text-sm mt-1">{errors.residential_address.message}</p>}
          </div>
          <div>
            <Label htmlFor="source_of_funds">{ui("Source of Funds")}</Label>
            <Select onValueChange={(value) => { setSubmitStatus(null); setValue("source_of_funds", value, { shouldValidate: true }); }} value={sourceOfFunds}>
                <SelectTrigger id="source_of_funds">
                    <SelectValue placeholder={ui("Select your primary source of funds")} />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="Salary">{ui("Salary")}</SelectItem>
                    <SelectItem value="Inheritance">{ui("Inheritance")}</SelectItem>
                    <SelectItem value="Investment Income">{ui("Investment Income")}</SelectItem>
                    <SelectItem value="Business Profit">{ui("Business Profit")}</SelectItem>
                    <SelectItem value="Other">{ui("Other")}</SelectItem>
                </SelectContent>
            </Select>
            <input type="hidden" {...register("source_of_funds", { required: ui("Source of funds is required") })} />
            {errors.source_of_funds && <p className="text-red-500 text-sm mt-1">{errors.source_of_funds.message}</p>}
          </div>
          
          <AnimatePresence>
            {submitStatus && (
              <motion.div
                role={submitStatus.success ? "status" : "alert"}
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className={`flex items-center gap-2 text-sm p-3 rounded-lg ${
                  submitStatus.success 
                    ? 'text-green-600 bg-green-50' 
                    : 'text-red-600 bg-red-50'
                }`}
              >
                {submitStatus.success ? (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    {ui("资料已保存，正在等待审核。")}
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4" />
                    {ui(submitStatus.error)}
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
          
          <div className="flex justify-end pt-4 border-t border-slate-200">
            <Button type="submit" disabled={isSubmitting || isLoading} className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700">
              {isSubmitting ? (
                <div className="flex items-center gap-2">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  {ui("Saving...")}
                </div>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4 mr-2" />
                  {ui("Save Information")}
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}