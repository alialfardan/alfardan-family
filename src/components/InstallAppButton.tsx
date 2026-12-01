import React, { useState, useEffect } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const InstallAppButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [showIOSInstructions, setShowIOSInstructions] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const checkStandalone = () => {
      const standaloneMatch = window.matchMedia('(display-mode: standalone)').matches;
      const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
      setIsStandalone(standaloneMatch || iosStandalone);
    };

    checkStandalone();

    const ua = window.navigator.userAgent || '';
    const iosDevice =
      /iPad|iPhone|iPod/i.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (isStandalone) {
    return null;
  }

  if (!deferredPrompt && !isIOS) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      try {
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setDeferredPrompt(null);
        }
      } catch {
        // Ignore prompt errors
      }
    } else if (isIOS) {
      setShowIOSInstructions((prev) => !prev);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center pt-1 pb-1 px-2 space-y-2">
      <button
        type="button"
        onClick={handleInstallClick}
        className="w-full sm:w-auto max-w-xs sm:max-w-md inline-flex items-center justify-center gap-2 px-6 sm:px-8 py-2.5 sm:py-3 bg-white hover:bg-emerald-50/90 text-emerald-900 border-2 border-emerald-700/80 rounded-2xl text-xs sm:text-sm font-extrabold font-['Alexandria'] shadow-md hover:shadow-lg transition-all transform hover:-translate-y-0.5 active:scale-95 cursor-pointer"
      >
        <span>📲 تثبيت التطبيق على الجوال</span>
      </button>

      {isIOS && showIOSInstructions && (
        <div className="max-w-md mx-auto bg-emerald-50/95 border border-emerald-200 rounded-xl px-4 py-2.5 shadow-xs text-center">
          <p className="text-xs sm:text-sm text-emerald-950 font-medium leading-relaxed">
            لتثبيت التطبيق: اضغط زر المشاركة ⬆️ في Safari ثم اختر «إضافة إلى الشاشة الرئيسية»
          </p>
        </div>
      )}
    </div>
  );
};
