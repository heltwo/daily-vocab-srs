import {
  BookOpenCheck,
  Library,
  LogOut,
  Moon,
  PlusCircle,
  RotateCcw,
  Shuffle,
  Sun,
} from 'lucide-react';
import { AppTab } from '../types/vocab';

interface NavbarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  dueCount: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  userEmail?: string | null;
  userAvatarUrl?: string | null;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: typeof RotateCcw;
}> = [
  { id: 'review', label: '오늘의 복습', shortLabel: '복습', icon: RotateCcw },
  { id: 'quiz', label: '무작위 퀴즈', shortLabel: '퀴즈', icon: Shuffle },
  { id: 'add', label: '표현 추가', shortLabel: '추가', icon: PlusCircle },
  { id: 'library', label: '목록 & 통계', shortLabel: '목록·통계', icon: Library },
];

export function Navbar({
  activeTab,
  onTabChange,
  dueCount,
  theme,
  onToggleTheme,
  userEmail,
  userAvatarUrl,
  onSignOut,
}: NavbarProps) {
  return (
    <>
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Brand */}
          <button
            type="button"
            onClick={() => onTabChange('review')}
            className="flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/25">
              <BookOpenCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="whitespace-nowrap text-sm font-bold tracking-tight text-slate-900 dark:text-white sm:text-base">
                Daily Vocab SRS
              </div>
              <div className="hidden whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400 sm:block md:hidden lg:block">
                영어 단어·구동사·구문 간격 반복 학습
              </div>
            </div>
          </button>

          {/* Desktop Tabs */}
          <nav className="hidden shrink-0 items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90 md:flex">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-all lg:px-3 lg:text-sm ${
                    isActive
                      ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'review' && dueCount > 0 && (
                    <span
                      className={`ml-0.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                        isActive
                          ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                          : 'bg-rose-500 text-white'
                      }`}
                    >
                      {dueCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: User + Theme Toggle + Sign Out */}
          <div className="flex shrink-0 items-center gap-1.5 lg:gap-2">
            {userEmail && (
              <div
                title={userEmail}
                className="hidden shrink-0 items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-800/60 xl:flex"
              >
                {userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                    {userEmail.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="max-w-[140px] truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                  {userEmail}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
              title={theme === 'dark' ? '라이트 모드' : '다크 모드'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="로그아웃"
              title="로그아웃"
              className="flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-rose-900/70 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline md:hidden lg:inline">로그아웃</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-4 px-2 py-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-xs font-medium transition ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {item.id === 'review' && dueCount > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-rose-500 px-1 py-0.5 text-[10px] font-bold leading-none text-white">
                      {dueCount}
                    </span>
                  )}
                </div>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
