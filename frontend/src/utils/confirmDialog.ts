export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  tone?: 'danger' | 'primary';
}

export interface ConfirmDialogRequest extends Required<ConfirmDialogOptions> {
  resolve: (value: boolean) => void;
}

type ConfirmListener = (req: ConfirmDialogRequest | null) => void;

let listener: ConfirmListener | null = null;

export function registerConfirmListener(fn: ConfirmListener | null) {
  listener = fn;
}

export function confirmAction(
  input: string | ConfirmDialogOptions
): Promise<boolean> {
  const opts: ConfirmDialogOptions =
    typeof input === 'string' ? { message: input } : input;

  if (!listener) {
    return Promise.resolve(window.confirm(opts.message));
  }

  return new Promise<boolean>((resolve) => {
    listener!({
      title: opts.title || 'Confirmar acción',
      message: opts.message,
      confirmText: opts.confirmText || 'Confirmar',
      cancelText: opts.cancelText || 'Cancelar',
      tone: opts.tone || 'danger',
      resolve,
    });
  });
}
