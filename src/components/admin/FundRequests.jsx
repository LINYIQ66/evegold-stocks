import { useUi } from '@/components/common/LanguageProvider';
import { openDocument } from '@/lib/privateDocuments';
import WithdrawalReview from './withdrawal/WithdrawalReview';

import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle, XCircle, Search, ExternalLink, Loader2 } from "lucide-react";

export default function FundRequests({ requests, users = [], onUpdateRequest, isLoading }) {
  const ui = useUi();
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isSubmitting, setIsSubmitting] = useState(false); // BUG FIX 1: Add submitting state

  const [result,setResult]=useState(null)
  const busy=React.useRef(false)
  const handleReview = (request) => {
    setResult(null);
    setSelectedRequest(request);
    setNotes(request.admin_notes || "");
    setIsModalOpen(true);
  };

  const handleSubmit = async (status, note = notes, extra = {}) => {
    if(busy.current || result?.review)return
    busy.current=true
    setIsSubmitting(true); // BUG FIX 1: Set submitting true
    try {
      const receipt=await onUpdateRequest(selectedRequest.id, status, note, extra);
      if(!receipt?.success){setResult(receipt);return}
      setResult({...receipt,status});
      setIsModalOpen(false);
      setSelectedRequest(null);
      setNotes("");
    } catch (error) {
      console.error(ui("Failed to update request:"), error);
      setResult({review:true,error:'审核结果待核对，请勿重复提交。'})
    } finally {
      busy.current=false
      setIsSubmitting(false); // BUG FIX 1: Set submitting false
    }
  };

  const getStatusBadge = (status) => {
    const styles = {
      pending: "bg-yellow-100 text-yellow-800",
      processing: "bg-blue-100 text-blue-800",
      processing_review: "bg-orange-100 text-orange-800",
      approved: "bg-green-100 text-green-800",
      rejected: "bg-red-100 text-red-800",
    };
    return <Badge className={styles[status]}>{ui.status(status)}</Badge>;
  };

  const filteredRequests = requests.filter(r => 
    (statusFilter === 'all' || r.status === statusFilter) &&
    (r.user_email.toLowerCase().includes(searchTerm.toLowerCase()) || r.id.includes(searchTerm))
  );

  return (
    <>
      <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
        <CardHeader>
          <CardTitle>{ui("Fund Requests Management")}</CardTitle>
          {result?.success && <p role="status">{ui("审核完成 ·")} {ui.status(result.status)} · {result.amount} {result.asset} · {result.reference}</p>}
          <div className="flex flex-col md:flex-row gap-4 mt-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <Input 
                placeholder={ui("Search by user email or request ID...")}
                className="pl-10"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder={ui("Filter by status")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{ui("All Statuses")}</SelectItem>
                <SelectItem value="pending">{ui("Pending")}</SelectItem>
                <SelectItem value="processing">{ui.status("processing")}</SelectItem>
                <SelectItem value="processing_review">{ui.status("processing_review")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{ui("User")}</TableHead>
                <TableHead>{ui("Type")}</TableHead>
                <TableHead>{ui("Asset")}</TableHead>
                <TableHead>{ui("Amount")}</TableHead>
                <TableHead>{ui("Method")}</TableHead>
                <TableHead>{ui("Date")}</TableHead>
                <TableHead>{ui("Status")}</TableHead>
                <TableHead>{ui("Actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={8} className="text-center">{ui("Loading requests...")}</TableCell></TableRow>
              ) : filteredRequests.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center">{ui("No requests found.")}</TableCell></TableRow>
              ) : (
                filteredRequests.map(request => (
                  <TableRow key={request.id}>
                    <TableCell className="font-medium">{request.user_email}</TableCell>
                    <TableCell className="capitalize">{ui.status(request.request_type)}</TableCell>
                    <TableCell>{request.asset}</TableCell>
                    <TableCell>{request.amount.toFixed(2)} {request.asset}</TableCell>
                    <TableCell>{ui.status(request.method)}</TableCell>
                    <TableCell>{ui.date(request.created_date)}</TableCell>
                    <TableCell>{getStatusBadge(request.status)}</TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" onClick={() => handleReview(request)}>{ui("Review")}</Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      
      {selectedRequest && (
        <Dialog open={isModalOpen} onOpenChange={open=>{if(!busy.current)setIsModalOpen(open)}}>
          <DialogContent className="max-w-2xl max-h-[92dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{ui("Review Fund Request")}</DialogTitle>
            </DialogHeader>
            {selectedRequest.request_type === 'withdrawal' ? (
              <WithdrawalReview key={selectedRequest.id} request={selectedRequest} account={users.find(row => row.email === selectedRequest.user_email)} onSubmit={handleSubmit} busy={isSubmitting} result={result} />
            ) : <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div><p className="font-semibold">{ui("User:")}</p><p>{selectedRequest.user_email}</p></div>
                <div><p className="font-semibold">{ui("Request ID:")}</p><p className="text-sm">{selectedRequest.id}</p></div>
                <div><p className="font-semibold">{ui("Type:")}</p><p className="capitalize">{ui.status(selectedRequest.request_type)}</p></div>
                <div><p className="font-semibold">{ui("Status:")}</p>{getStatusBadge(selectedRequest.status)}</div>
                <div><p className="font-semibold">{ui("Asset:")}</p><p>{selectedRequest.asset}</p></div>
                <div><p className="font-semibold">{ui("Amount:")}</p><p>{selectedRequest.amount.toFixed(2)} {selectedRequest.asset}</p></div>
                <div><p className="font-semibold">{ui("Method:")}</p><p>{ui.status(selectedRequest.method)}</p></div>
                {selectedRequest.proof_of_payment_url && (
                    <div>
                        <p className="font-semibold">{ui("Proof of Payment:")}</p>
                        <button type="button" onClick={() => openDocument(selectedRequest.proof_of_payment_url)} className="text-blue-600 hover:underline flex items-center gap-1">
                            {ui("View Proof")} <ExternalLink className="w-4 h-4" />
                        </button>
                    </div>
                )}
              </div>
              <div>
                <p className="font-semibold mb-2">{ui("Admin Notes:")}</p>
                <Textarea 
                  placeholder={ui("Add review notes here...")}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={isSubmitting} // Disable textarea during submission
                />
              </div>
              {result?.error && <p role="alert" className="text-red-700">{result.error} · {selectedRequest.id}</p>}
              <div className="flex justify-end gap-4 pt-4">
                <Button variant="outline" className="gap-2 text-red-600 border-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => handleSubmit('rejected')} disabled={isSubmitting || result?.review}>
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />} {ui("Reject")}
                </Button>
                <Button className="gap-2 bg-green-600 hover:bg-green-700" onClick={() => handleSubmit('approved')} disabled={isSubmitting || result?.review}>
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} {ui("Approve")}
                </Button>
              </div>
            </div>}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}