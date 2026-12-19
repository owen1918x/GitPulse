import type { VariantProps } from 'class-variance-authority';
import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-colors disabled:pointer-events-none',
  {
    variants: {
      variant: {
        default: 'primary',
        outline: 'btn',
        secondary: 'btn bg-[var(--hover)]!',
        ghost: 'icon',
        quiet: 'icon quiet',
        link: 'link',
        destructive: 'btn text-[var(--danger)]!',
      },
      size: {
        default: '',
        sm: 'min-h-7! px-2! py-1! text-xs!',
        lg: 'min-h-11! px-5!',
        icon: 'icon size-8! p-0!',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);
export type ButtonVariants = VariantProps<typeof buttonVariants>;
