import { useLanguage } from '@/components/common/LanguageProvider'
import { useToast } from "@/components/ui/use-toast";
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
} from "@/components/ui/toast";

export function Toaster() {
  const { toasts, dismiss } = useToast();
  const { copy } = useLanguage();
  // The local toast primitives are plain divs. No idle overlay or second viewport.
  const visible = toasts.filter(item => item.open !== false);
  if (!visible.length) return null;

  return (
    <ToastProvider>
      {visible.map(function ({ id, title, description, action, variant, className }) {
        return (
          <Toast key={id} variant={variant} className={className} role={variant === "destructive" ? "alert" : "status"}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose type="button" aria-label={copy("关闭","Close")} onClick={() => dismiss(id)} />
          </Toast>
        );
      })}
    </ToastProvider>
  );
} 