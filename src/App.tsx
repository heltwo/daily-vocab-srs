import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { CloudUpload, Loader2, X } from 'lucide-react';
import { AddTab } from './components/AddTab';
import { LibraryTab } from './components/LibraryTab';
import { LoginScreen } from './components/LoginScreen';
import { Navbar } from './components/Navbar';
import { RandomQuizTab } from './components/RandomQuizTab';
import { ReviewTab } from './components/ReviewTab';
import { ToastContainer, ToastMessage } from './components/Toast';
import { useTheme } from './hooks/useTheme';
import { supabase } from './lib/supabase';
import { storageService } from './services/storageService';
import { AppTab, NewVocabInput, ReviewRating, VocabItem } from './types/vocab';
import { isDueForReview } from './utils/date';
import { calculateSM2 } from './utils/sm2';

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  const [activeTab, setActiveTab] = useState<AppTab>('review');
  const [libraryInitialSearch, setLibraryInitialSearch] = useState('');
  const [items, setItems] = useState<VocabItem[]>([]);
  const [todayReviewedCount, setTodayReviewedCount] = useState(0);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // Legacy localStorage migration banner state
  const [localBackupItems, setLocalBackupItems] = useState<VocabItem[]>([]);
  const [isMigratingLocal, setIsMigratingLocal] = useState(false);
  const [migrationDismissed, setMigrationDismissed] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(1);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(
      () => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      },
      type === 'error' ? 8000 : 3600
    );
  }, []);

  // 1. Initialize & subscribe to Supabase Auth session
  useEffect(() => {
    if (!supabase) {
      setIsAuthChecking(false);
      return;
    }

    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setIsAuthChecking(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setIsAuthChecking(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const sessionUserId = session?.user?.id ?? null;

  // 2. Load cloud vocab & check legacy localStorage backup after login
  useEffect(() => {
    if (!sessionUserId) {
      setItems([]);
      setTodayReviewedCount(0);
      setLocalBackupItems([]);
      setMigrationDismissed(false);
      return;
    }

    let mounted = true;
    async function loadUserData() {
      setIsLoadingData(true);
      try {
        const [loadedItems, stats] = await Promise.all([
          storageService.getAll(),
          storageService.getTodayStats(),
        ]);
        if (!mounted) return;
        setItems(loadedItems);
        setTodayReviewedCount(stats.reviewedCount);
        setLocalBackupItems(storageService.getLocalBackupItems());
      } catch (err) {
        if (!mounted) return;
        console.error('[App:loadUserData] 데이터 로드 실패:', err);
        notify(
          'error',
          err instanceof Error ? err.message : '클라우드 데이터를 불러오지 못했습니다.'
        );
      } finally {
        if (mounted) setIsLoadingData(false);
      }
    }

    void loadUserData();
    return () => {
      mounted = false;
    };
  }, [sessionUserId, notify]);

  const dueCount = useMemo(
    () => items.filter((item) => isDueForReview(item.nextReviewDate)).length,
    [items]
  );

  const handleSignOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    notify('info', '로그아웃되었습니다.');
  }, [notify]);

  const handleMigrateLocalToCloud = useCallback(async () => {
    if (localBackupItems.length === 0 || isMigratingLocal) return;
    setIsMigratingLocal(true);
    try {
      const result = await storageService.migrateLocalItemsToCloud(localBackupItems);
      if (result.importedItems.length > 0) {
        setItems((prev) => [...result.importedItems, ...prev]);
      }
      setLocalBackupItems([]);
      if (result.skippedCount > 0) {
        notify(
          'success',
          `기존 로컬 데이터 ${result.importedCount}개를 클라우드로 가져왔습니다. (중복 ${result.skippedCount}개 제외)`
        );
      } else {
        notify(
          'success',
          `기존 로컬 데이터 ${result.importedCount}개를 클라우드로 가져왔습니다.`
        );
      }
    } catch (err) {
      console.error('[App:handleMigrateLocalToCloud] 로컬 데이터 마이그레이션 실패:', err);
      notify(
        'error',
        err instanceof Error ? err.message : '로컬 데이터 가져오기에 실패했습니다.'
      );
    } finally {
      setIsMigratingLocal(false);
    }
  }, [localBackupItems, isMigratingLocal, notify]);

  const handleSeedSamples = useCallback(async () => {
    try {
      const created = await storageService.seedSampleData();
      setItems((prev) => [...created, ...prev]);
      notify('success', `추천 샘플 표현 ${created.length}개가 추가되었습니다.`);
    } catch (err) {
      console.error('[App:handleSeedSamples] 샘플 데이터 추가 실패:', err);
      notify(
        'error',
        err instanceof Error ? err.message : '샘플 데이터를 불러오지 못했습니다.'
      );
    }
  }, [notify]);

  const handleRateItem = useCallback(
    async (item: VocabItem, rating: ReviewRating) => {
      try {
        const sm2 = calculateSM2(item, rating);
        const updatedItem: VocabItem = {
          ...item,
          interval: sm2.interval,
          repetition: sm2.repetition,
          easeFactor: sm2.easeFactor,
          nextReviewDate: sm2.nextReviewDate,
        };
        const saved = await storageService.updateItem(updatedItem);
        const nextStats = await storageService.incrementTodayReviewed();
        setItems((prev) => prev.map((it) => (it.id === saved.id ? saved : it)));
        setTodayReviewedCount(nextStats.reviewedCount);
      } catch (err) {
        console.error('[App:handleRateItem] 복습 결과 저장 실패:', err);
        notify(
          'error',
          err instanceof Error ? err.message : '복습 결과를 저장하지 못했습니다.'
        );
      }
    },
    [notify]
  );

  const handleAddSingle = useCallback(
    async (input: NewVocabInput) => {
      try {
        const created = await storageService.addItem(input);
        setItems((prev) => [created, ...prev]);
      } catch (err) {
        console.error('[App:handleAddSingle] 표현 저장 실패:', err);
        notify(
          'error',
          err instanceof Error ? err.message : '표현 저장에 실패했습니다.'
        );
        throw err;
      }
    },
    [notify]
  );

  const handleBulkAdd = useCallback(
    async (inputs: NewVocabInput[]) => {
      try {
        const created = await storageService.bulkAddItems(inputs);
        setItems((prev) => [...created, ...prev]);
      } catch (err) {
        console.error('[App:handleBulkAdd] 일괄 등록 실패:', err);
        notify(
          'error',
          err instanceof Error ? err.message : '일괄 등록에 실패했습니다.'
        );
        throw err;
      }
    },
    [notify]
  );

  const handleUpdateItem = useCallback(
    async (updated: VocabItem) => {
      try {
        const saved = await storageService.updateItem(updated);
        setItems((prev) => prev.map((it) => (it.id === saved.id ? saved : it)));
        notify('success', '표현이 수정되었습니다.');
      } catch (err) {
        console.error('[App:handleUpdateItem] 표현 수정 실패:', err);
        notify(
          'error',
          err instanceof Error ? err.message : '표현 수정에 실패했습니다.'
        );
        throw err;
      }
    },
    [notify]
  );

  const handleDeleteItem = useCallback(
    async (id: string) => {
      try {
        await storageService.deleteItem(id);
        setItems((prev) => prev.filter((it) => it.id !== id));
        notify('info', '표현이 삭제되었습니다.');
      } catch (err) {
        console.error('[App:handleDeleteItem] 표현 삭제 실패:', err);
        notify(
          'error',
          err instanceof Error ? err.message : '표현 삭제에 실패했습니다.'
        );
        throw err;
      }
    },
    [notify]
  );

  const handleForceReview = useCallback(
    async (id: string) => {
      try {
        const updated = await storageService.forceReviewToday(id);
        if (updated) {
          setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
          notify('success', `"${updated.expression}" 표현이 오늘의 복습에 추가되었습니다.`);
        }
      } catch (err) {
        console.error('[App:handleForceReview] 복습 일정 초기화 실패:', err);
        notify(
          'error',
          err instanceof Error ? err.message : '복습 일정 초기화에 실패했습니다.'
        );
        throw err;
      }
    },
    [notify]
  );

  const handleNavigateToLibrary = useCallback((initialQuery = '') => {
    setLibraryInitialSearch(initialQuery);
    setActiveTab('library');
  }, []);

  const handleTabChange = useCallback((tab: AppTab) => {
    if (tab !== 'library') {
      setLibraryInitialSearch('');
    }
    setActiveTab(tab);
  }, []);

  // Auth session checking splash
  if (isAuthChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        <div className="flex items-center gap-2.5 text-sm font-medium">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
          <span>로그인 상태를 확인하는 중...</span>
        </div>
      </div>
    );
  }

  // Unauthenticated view: clean Email Sign-In screen only
  if (!session) {
    return (
      <>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <LoginScreen theme={theme} onToggleTheme={toggleTheme} />
      </>
    );
  }

  const userEmail = session.user.email ?? null;
  const userAvatarUrl =
    typeof session.user.user_metadata?.avatar_url === 'string'
      ? session.user.user_metadata.avatar_url
      : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <Navbar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        dueCount={dueCount}
        theme={theme}
        onToggleTheme={toggleTheme}
        userEmail={userEmail}
        userAvatarUrl={userAvatarUrl}
        onSignOut={() => void handleSignOut()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
        {/* LocalStorage -> Supabase Migration Banner */}
        {localBackupItems.length > 0 && !migrationDismissed && (
          <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-sky-50/80 to-violet-50/70 p-4 shadow-xs dark:border-indigo-900/70 dark:from-indigo-950/50 dark:via-slate-900 dark:to-violet-950/30 sm:flex-row sm:items-center sm:justify-between animate-fade-slide">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <CloudUpload className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  이 브라우저에 저장된 기존 로컬 표현 {localBackupItems.length}개가 있습니다
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  클라우드로 가져오면 복습 이력(간격·연속 정답·예정일)까지 그대로 동기화됩니다.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center">
              <button
                type="button"
                disabled={isMigratingLocal}
                onClick={() => void handleMigrateLocalToCloud()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 sm:text-sm"
              >
                {isMigratingLocal ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    업로드 중...
                  </>
                ) : (
                  <>
                    <CloudUpload className="h-4 w-4" />
                    기존 로컬 데이터 {localBackupItems.length}개를 클라우드로 가져오기
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isMigratingLocal}
                onClick={() => setMigrationDismissed(true)}
                aria-label="배너 닫기"
                title="나중에 하기"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {isLoadingData ? (
          <div className="flex min-h-[300px] items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
            <span>클라우드 학습 데이터를 불러오는 중...</span>
          </div>
        ) : (
          <>
            {activeTab === 'review' && (
              <ReviewTab
                items={items}
                todayReviewedCount={todayReviewedCount}
                onRateItem={handleRateItem}
                onNavigate={handleTabChange}
                onSeedSamples={handleSeedSamples}
              />
            )}
            {activeTab === 'quiz' && (
              <RandomQuizTab
                items={items}
                onNavigate={handleTabChange}
                onForceReview={handleForceReview}
                onSeedSamples={handleSeedSamples}
              />
            )}
            {activeTab === 'add' && (
              <AddTab
                existingItems={items}
                onAddSingle={handleAddSingle}
                onBulkAdd={handleBulkAdd}
                onOverwriteExisting={handleUpdateItem}
                onForceReview={handleForceReview}
                onNavigateToLibrary={handleNavigateToLibrary}
                onNotify={notify}
              />
            )}
            {activeTab === 'library' && (
              <LibraryTab
                items={items}
                initialSearchQuery={libraryInitialSearch}
                todayReviewedCount={todayReviewedCount}
                onUpdateItem={handleUpdateItem}
                onDeleteItem={handleDeleteItem}
                onForceReview={handleForceReview}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;
