import clsx, { type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Join class names and let later Tailwind utilities override earlier ones (e.g. w-full → w-20). */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
