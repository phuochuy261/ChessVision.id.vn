import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({ variant = 'secondary', loading = false, icon, children, className = '', disabled, ...props }: ButtonProps) {
  const variants: Record<Variant, string> = {
    primary: 'border-brand-primary bg-brand-primary text-[#111] hover:bg-brand-primary-hover',
    secondary: 'border-white/10 bg-bg-panel-light text-white hover:bg-[#343434]',
    danger: 'border-[#D9534F]/40 bg-[#D9534F]/10 text-[#ef8d89] hover:bg-[#D9534F]/20',
    ghost: 'border-transparent bg-transparent text-[#b5b5b5] hover:bg-white/[0.06] hover:text-white',
  };
  return (
    <button data-ui-button={variant} disabled={disabled || loading} className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/60 disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`} {...props}>
      {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : icon}
      {children}
    </button>
  );
}
