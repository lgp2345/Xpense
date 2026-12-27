import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
export function LeaveDialog({
  cancel,
  proceed,
  saving,
  error,
}: {
  cancel: () => void;
  proceed: (save: boolean) => void;
  saving: boolean;
  error: string;
}) {
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) cancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogTitle>保存当前模板的修改？</AlertDialogTitle>
        <AlertDialogDescription>切换后将丢弃尚未保存的内容。</AlertDialogDescription>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <Button variant="outline" disabled={saving} onClick={cancel}>
            取消
          </Button>
          <Button variant="ghost" disabled={saving} onClick={() => proceed(false)}>
            放弃修改并切换
          </Button>
          <Button disabled={saving} onClick={() => proceed(true)}>
            保存并切换
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
