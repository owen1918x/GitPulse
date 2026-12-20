import type { VariantProps } from 'class-variance-authority';
import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-colors disabled:pointer-events-none',
  {
    variants: {
      variant: {
        solid: 'primary',
        soft: 'btn soft',
        outline: 'btn',
        ghost: 'icon',
        surface: 'btn surface',
        link: 'link',
      },
      tone: {
        neutral: '',
        danger: 'danger',
      },
      size: {
        sm: 'min-h-7! px-2! py-1! text-xs!',
        md: '',
        lg: 'min-h-8! px-3!',
      },
      uniform: {
        true: '',
        false: '',
      },
      pill: {
        true: '',
        false: '',
      },
    },
    compoundVariants: [
      { variant: 'ghost', uniform: false, class: 'quiet' },
      { size: 'sm', uniform: true, class: 'px-0!' },
      { size: 'sm', uniform: false, pill: true, class: 'px-[11px]!' },
    ],
    defaultVariants: { variant: 'solid', tone: 'neutral', size: 'md', uniform: false, pill: false },
  },
);
export type ButtonVariants = VariantProps<typeof buttonVariants>;
