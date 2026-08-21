import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> { children: ReactNode; interactive?: boolean }

export function Card({ children, interactive = false, className = '', ...props }: CardProps) {
  return <div className={`rounded-2xl border border-white/[0.08] bg-[#232323] shadow-[0_8px_24px_rgba(0,0,0,0.14)] ${interactive ? 'transition-all duration-200 hover:-translate-y-0.5 hover:border-white/[0.14] hover:shadow-[0_12px_30px_rgba(0,0,0,0.2)]' : ''} ${className}`} {...props}>{children}</div>;
}
