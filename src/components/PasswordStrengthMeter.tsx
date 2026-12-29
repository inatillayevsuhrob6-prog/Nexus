import React from 'react';
import { ShieldAlert, ShieldCheck, ShieldHalf } from 'lucide-react';

interface PasswordStrengthMeterProps {
  password: string;
}

export interface PasswordStrengthInfo {
  level: 'empty' | 'weak' | 'medium' | 'strong';
  label: string;
  tip: string;
  score: number;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthInfo {
  if (!password) {
    return {
      level: 'empty',
      label: '',
      tip: '6 xonali yoki qisqaroq kod ham bo‘ladi. Katta harf, raqam va belgi qo‘shsangiz yanada kuchli bo‘ladi.',
      score: 0,
    };
  }
  let points = 0;
  if (password.length >= 6) points += 1;
  if (password.length >= 10) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^a-zA-Z0-9]/.test(password)) points += 1;

  if (password.length < 6 || points <= 2) {
    return {
      level: 'weak',
      label: 'Kuchsiz',
      tip: 'Qisqa parol bilan ham saqlasa bo‘ladi, lekin 8+ belgi, katta harf va raqam qo‘shish xavfsizroq.',
      score: 1,
    };
  }
  if (points <= 3) {
    return {
      level: 'medium',
      label: 'O‘rta',
      tip: 'Yaxshi! Maxsus belgi (! @ # $) yoki uzunroq qilsangiz kuchli bo‘ladi.',
      score: 2,
    };
  }
  return {
    level: 'strong',
    label: 'Kuchli',
    tip: 'A’lo! Parolingiz ishonchli va xavfsiz.',
    score: 3,
  };
}

export const PasswordStrengthMeter: React.FC<PasswordStrengthMeterProps> = ({ password }) => {
  const info = evaluatePasswordStrength(password);
  if (info.level === 'empty') {
    return (
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
        {info.tip}
      </p>
    );
  }

  const barColors = {
    weak: 'bg-rose-500',
    medium: 'bg-amber-500',
    strong: 'bg-emerald-500',
  }[info.level];

  const textColors = {
    weak: 'text-rose-600 dark:text-rose-400',
    medium: 'text-amber-600 dark:text-amber-400',
    strong: 'text-emerald-600 dark:text-emerald-400',
  }[info.level];

  const Icon =
    info.level === 'strong'
      ? ShieldCheck
      : info.level === 'medium'
        ? ShieldHalf
        : ShieldAlert;

  return (
    <div className="mt-2 space-y-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        {[1, 2, 3].map((step) => (
          <div
            key={step}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              step <= info.score ? barColors : 'bg-slate-200 dark:bg-slate-800'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className={`inline-flex items-center gap-1 font-semibold ${textColors}`}>
          <Icon className="w-3.5 h-3.5 shrink-0" />
          <span>Parol darajasi: {info.label}</span>
        </span>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
        {info.tip}
      </p>
    </div>
  );
};
