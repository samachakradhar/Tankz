import { Component, Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';
import LoginAndLoader from './components/lobby/LoginAndLoader';
import Lobby from './components/lobby/Lobby';
import SettingsModal from './components/lobby/SettingsModal';
import {
  canLockOrientation,
  enterLandscapeFullscreen,
  isCoarseMobile,
  isIOSDevice,
} from './utils/mobileFullscreen';

const loadStagesScreen = () => import('./components/lobby/StagesScreen');
const loadTankersGarage = () => import('./components/lobby/TankersGarage');
const loadMissilesPage = () => import('./components/lobby/MissilesPage');
const loadGameCanvas = () => import('./components/game/GameCanvas');

const StagesScreen = lazy(loadStagesScreen);
const TankersGarage = lazy(loadTankersGarage);
const MissilesPage = lazy(loadMissilesPage);
const GameCanvas = lazy(loadGameCanvas);
import { preloadMissilesAssets, preloadTankersAssets } from './utils/assetPreloader';
import {
  DEFAULT_EQUIPPED_MISSILES,
  DEFAULT_UNLOCKED_MISSILES,
  MAX_EQUIPPED_MISSILES,
  MISSILES,
  TANKS,
  getMainStageCompletion,
  getNextStageLevel,
  getStageAndLevel,
  getTankStats,
  isLevelUnlocked,
} from './data/gameData';
import {
  LEVEL_PROGRESSION_VERSION,
  MISSILE_ECONOMY_VERSION,
  TANK_ECONOMY_VERSION,
  loadProgress,
  resetProgress,
  saveProgress,
} from './utils/storage';
import { soundManager } from './utils/soundManager';

class GameErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'Unexpected display error',
    };
  }

  componentDidCatch(error, info) {
    console.error('[TKP Games] Screen error caught by ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-dvh w-screen items-center justify-center bg-slate-950 p-4 text-white">
          <div className="w-full max-w-md rounded-3xl border-[4px] border-amber-400 bg-slate-900 p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl text-amber-300 mb-2">Oops! Screen Reset</h2>
            <p className="text-xs sm:text-sm text-slate-300 mb-5 break-words">
              {this.state.message}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  this.props.onRecoverLobby?.();
                }}
                className="arcade-btn rounded-xl border-[3px] border-black bg-amber-400 px-5 py-2.5 font-display text-sm text-slate-950 uppercase cursor-pointer"
              >
                Back to Lobby
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="arcade-btn rounded-xl border-[3px] border-black bg-slate-700 px-5 py-2.5 font-display text-sm text-white uppercase cursor-pointer"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [screen, setScreen] = useState('splash'); // 'splash' | 'lobby' | 'stages' | 'garage' | 'missiles' | 'game'
  const [modal, setModal] = useState(null); // null | 'settings'
  const [progress, setProgress] = useState(() => loadProgress());
  const [playerName, setPlayerName] = useState(() => {
    try {
      return window.localStorage.getItem('tkp_player_name') || 'Commander';
    } catch {
      return 'Commander';
    }
  });
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [rotateTip, setRotateTip] = useState('');
  const [activeMatch, setActiveMatch] = useState({
    stageId: 'forest',
    levelNumber: 1,
    nonce: 0,
  });

  const handleEnterLandscape = useCallback(async () => {
    soundManager.unlock();
    soundManager.playClick();
    const res = await enterLandscapeFullscreen();
    if (!res.locked) {
      if (isIOSDevice()) {
        setRotateTip('iPhone tip: Tap Share → Add to Home Screen for full-screen landscape without the Safari bar.');
      } else if (!canLockOrientation()) {
        setRotateTip('Turn your phone sideways — or tap "Continue anyway" below.');
      } else if (!res.fullscreen) {
        setRotateTip('Tap again or allow fullscreen so Tankz can auto-rotate into landscape.');
      }
    } else {
      setRotateTip('');
    }
  }, []);

  // Normalize stale pre-migration React state (e.g. open Vite HMR tab), sync audio, and persist localStorage
  useEffect(() => {
    const needTankMigration = progress.tankEconomyVersion !== TANK_ECONOMY_VERSION;
    const needMissileMigration = progress.missileEconomyVersion !== MISSILE_ECONOMY_VERSION;
    const needLevelMigration = progress.levelProgressionVersion !== LEVEL_PROGRESSION_VERSION;
    if (needTankMigration || needMissileMigration || needLevelMigration) {
      setProgress((prev) => {
        const fixTank = prev.tankEconomyVersion !== TANK_ECONOMY_VERSION;
        const fixMissile = prev.missileEconomyVersion !== MISSILE_ECONOMY_VERSION;
        const fixLevel = prev.levelProgressionVersion !== LEVEL_PROGRESSION_VERSION;
        if (!fixTank && !fixMissile && !fixLevel) return prev;
        return {
          ...prev,
          ...(fixTank
            ? {
                tankEconomyVersion: TANK_ECONOMY_VERSION,
                unlockedTanks: ['recruit-scout'],
                selectedTank: 'recruit-scout',
              }
            : {}),
          ...(fixMissile
            ? {
                missileEconomyVersion: MISSILE_ECONOMY_VERSION,
                unlockedMissiles: [...DEFAULT_UNLOCKED_MISSILES],
                equippedMissiles: [...DEFAULT_EQUIPPED_MISSILES],
              }
            : {}),
          ...(fixLevel
            ? {
                levelProgressionVersion: LEVEL_PROGRESSION_VERSION,
                unlockedLevels: ['forest-1'],
                completedLevels: {},
                selectedStage: 'forest',
                selectedLevel: 1,
              }
            : {}),
        };
      });
      return;
    }
    soundManager.setPreferences(progress.settings);
    saveProgress(progress);
  }, [progress]);

  // Preload lobby music during splash & reliably unlock/recover audio on any user gesture
  useEffect(() => {
    if (progress.settings.music) {
      soundManager.preloadLobbyMusic();
    }
    const unlockGesture = () => {
      if (!soundManager.ctx || soundManager.needsUnlock()) {
        soundManager.unlock();
      }
    };
    window.addEventListener('pointerdown', unlockGesture, { passive: true });
    window.addEventListener('click', unlockGesture, { passive: true });
    window.addEventListener('touchstart', unlockGesture, { passive: true });
    window.addEventListener('keydown', unlockGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockGesture);
      window.removeEventListener('click', unlockGesture);
      window.removeEventListener('touchstart', unlockGesture);
      window.removeEventListener('keydown', unlockGesture);
    };
  }, []);

  // Single source of truth for Lobby-only background music:
  // - splash: silent until Lobby appears
  // - lobby / stages / garage / missiles: soft looping lobby music (0.32 volume)
  // - game: immediately fades out & stops all background music so Dolby Beast SFX cut through cleanly
  useEffect(() => {
    if (screen === 'game') {
      soundManager.stopLobbyMusic({ reset: true });
      soundManager.setMode('battle');
    } else if (screen === 'splash') {
      soundManager.setMode('splash');
    } else {
      soundManager.startLobbyMusic();
    }
  }, [screen]);

  // Warm lazy UI chunks & Tankers/Missiles images in idle time right after entering the Lobby
  // so opening Tankers or Missiles is instantaneous on both laptop and mobile.
  useEffect(() => {
    if (screen !== 'lobby') return undefined;
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      loadTankersGarage().catch(() => {});
      loadMissilesPage().catch(() => {});
      loadStagesScreen().catch(() => {});
      preloadTankersAssets(progress.selectedTank);
      preloadMissilesAssets();
    };
    let idleId = 0;
    let timerId = 0;
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(warm, { timeout: 900 });
    } else {
      timerId = window.setTimeout(warm, 120);
    }
    return () => {
      cancelled = true;
      if (idleId && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (timerId) window.clearTimeout(timerId);
    };
  }, [screen, progress.selectedTank]);

  const handlePrefetchScreen = useCallback(
    (target) => {
      if (target === 'stages') loadStagesScreen().catch(() => {});
      else if (target === 'garage') {
        loadTankersGarage().catch(() => {});
        preloadTankersAssets(progress.selectedTank);
      } else if (target === 'missiles') {
        loadMissilesPage().catch(() => {});
        preloadMissilesAssets();
      } else if (target === 'game') {
        loadGameCanvas().catch(() => {});
      }
    },
    [progress.selectedTank]
  );

  const handleEnterLobby = useCallback((name) => {
    setPlayerName(name);
    soundManager.unlock();
    if (isCoarseMobile()) {
      enterLandscapeFullscreen();
    }
    soundManager.startLobbyMusic();
    setScreen('lobby');
  }, []);

  const handleOpenModal = (name) => {
    soundManager.playClick();
    setModal(name);
  };

  const handleCloseModal = () => {
    soundManager.playClick();
    setModal(null);
  };

  const handleSelectStageLevel = (stageId, levelNumber) => {
    soundManager.playClick();
    const { stage, level } = getStageAndLevel(stageId, levelNumber);
    if (!isLevelUnlocked(progress, stage.id, level.levelNumber)) {
      soundManager.playError();
      return;
    }
    setProgress((prev) => ({
      ...prev,
      selectedStage: stage.id,
      selectedLevel: level.levelNumber,
    }));
  };

  const handleLaunchBattle = (stageId = progress.selectedStage, levelNumber = progress.selectedLevel) => {
    const { stage, level } = getStageAndLevel(stageId, levelNumber);
    if (!isLevelUnlocked(progress, stage.id, level.levelNumber)) {
      soundManager.playError();
      return;
    }
    soundManager.playClick();
    soundManager.stopLobbyMusic({ reset: true });
    soundManager.setMode('battle');
    soundManager.unlock();
    if (isCoarseMobile()) {
      enterLandscapeFullscreen();
    }
    setModal(null);
    setActiveMatch((prev) => ({
      stageId: stage.id,
      levelNumber: level.levelNumber,
      nonce: prev.nonce + 1,
    }));
    setScreen('game');
  };

  const handleWinLevel = useCallback((stageId, levelNumber, scoreEarned, stars, coinsEarned = 0) => {
    setProgress((prev) => {
      const levelKey = `${stageId}-${levelNumber}`;
      const prevComp = prev.completedLevels?.[levelKey];
      const next = getNextStageLevel(stageId, levelNumber);
      const unlockedLevels = new Set(prev.unlockedLevels || ['forest-1']);
      if (next) {
        unlockedLevels.add(`${next.stageId}-${next.levelNumber}`);
      }
      const safeStars = Math.max(2, Math.min(3, Math.round(Number(stars || 3))));
      return {
        ...prev,
        totalScore: (prev.totalScore || 0) + scoreEarned,
        coins: (prev.coins || 0) + coinsEarned,
        unlockedLevels: Array.from(unlockedLevels),
        completedLevels: {
          ...(prev.completedLevels || {}),
          [levelKey]: {
            stars: Math.max(prevComp?.stars || 0, safeStars),
            bestScore: Math.max(prevComp?.bestScore || 0, scoreEarned),
          },
        },
      };
    });
  }, []);

  const handlePlayNextLevel = (stageId, levelNumber) => {
    const { stage, level } = getStageAndLevel(stageId, levelNumber);
    setProgress((prev) => ({
      ...prev,
      selectedStage: stage.id,
      selectedLevel: level.levelNumber,
    }));
    handleLaunchBattle(stage.id, level.levelNumber);
  };

  const handleSelectTank = (tankId) => {
    soundManager.playClick();
    setProgress((prev) => {
      if (!prev.unlockedTanks?.includes(tankId)) return prev;
      return {
        ...prev,
        selectedTank: tankId,
      };
    });
  };

  const handleUnlockTank = (tankId) => {
    const tank = TANKS.find((t) => t.id === tankId);
    if (!tank) return false;
    const stageStatus = getMainStageCompletion(progress.completedLevels);
    if (tank.requiresAllFiveStages && !stageStatus.allDone) return false;
    if (progress.unlockedTanks?.includes(tankId)) return false;
    if ((progress.coins || 0) < tank.cost) return false;

    soundManager.playCoinPurchase();
    setProgress((prev) => {
      const prevStageStatus = getMainStageCompletion(prev.completedLevels);
      if (tank.requiresAllFiveStages && !prevStageStatus.allDone) return prev;
      if (prev.unlockedTanks?.includes(tankId)) return prev;
      if ((prev.coins || 0) < tank.cost) return prev;
      return {
        ...prev,
        coins: (prev.coins || 0) - tank.cost,
        unlockedTanks: [...prev.unlockedTanks, tankId],
        selectedTank: tankId,
      };
    });
    return true;
  };

  const handleUpgradeTank = (tankId) => {
    if (!progress.unlockedTanks?.includes(tankId)) return;
    const curLvl = progress.tankUpgrades?.[tankId] || 1;
    const stats = getTankStats(tankId, curLvl);
    if (stats.upgradeCost === null || (progress.coins || 0) < stats.upgradeCost) return;

    soundManager.playUpgrade();
    setProgress((prev) => {
      if (!prev.unlockedTanks?.includes(tankId)) return prev;
      const lvl = prev.tankUpgrades?.[tankId] || 1;
      const s = getTankStats(tankId, lvl);
      if (s.upgradeCost === null || (prev.coins || 0) < s.upgradeCost) return prev;
      return {
        ...prev,
        coins: (prev.coins || 0) - s.upgradeCost,
        tankUpgrades: {
          ...(prev.tankUpgrades || {}),
          [tankId]: lvl + 1,
        },
      };
    });
  };

  const handleUnlockMissile = (missileId) => {
    const m = MISSILES.find((item) => item.id === missileId);
    if (!m) return false;
    if (progress.unlockedMissiles?.includes(missileId)) return false;
    if ((progress.coins || 0) < m.cost) return false;

    soundManager.playCoinPurchase();
    setProgress((prev) => {
      if (prev.unlockedMissiles?.includes(missileId)) return prev;
      if ((prev.coins || 0) < m.cost) return prev;
      const nextUnlocked = [...(prev.unlockedMissiles || ['basic-small', 'basic-medium', 'basic-large']), missileId];
      const curEq = prev.equippedMissiles || ['basic-small', 'basic-medium', 'basic-large'];
      const nextEquipped =
        curEq.length < MAX_EQUIPPED_MISSILES ? [...curEq, missileId] : curEq;
      return {
        ...prev,
        coins: (prev.coins || 0) - m.cost,
        unlockedMissiles: nextUnlocked,
        equippedMissiles: nextEquipped,
      };
    });
    return true;
  };

  const handleToggleEquipMissile = (missileId) => {
    soundManager.playClick();
    setProgress((prev) => {
      const m = MISSILES.find((item) => item.id === missileId);
      if (!m) return prev;
      if (m.cost > 0 && !prev.unlockedMissiles?.includes(missileId)) return prev;
      const cur = prev.equippedMissiles || ['basic-small', 'basic-medium', 'basic-large'];
      if (cur.includes(missileId)) {
        if (cur.length <= 1) return prev;
        return { ...prev, equippedMissiles: cur.filter((id) => id !== missileId) };
      }
      if (cur.length >= MAX_EQUIPPED_MISSILES) return prev;
      return { ...prev, equippedMissiles: [...cur, missileId] };
    });
  };

  const handleToggleMusic = () => {
    const nextMusic = !progress.settings.music;
    const nextSettings = { ...progress.settings, music: nextMusic };
    soundManager.setPreferences(nextSettings);
    soundManager.playClick();
    setProgress((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
  };

  const handleToggleSfx = () => {
    const nextSfx = !progress.settings.sfx;
    const nextSettings = { ...progress.settings, sfx: nextSfx };
    soundManager.setPreferences(nextSettings);
    if (nextSfx) soundManager.playClick();
    setProgress((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
  };

  const handleResetProgress = () => {
    soundManager.playClick();
    const fresh = resetProgress();
    setProgress(fresh);
    setModal(null);
  };

  return (
    <GameErrorBoundary
      onRecoverLobby={() => {
        setModal(null);
        soundManager.startLobbyMusic();
        setScreen('lobby');
      }}
    >
    <div className="relative w-screen h-dvh overflow-hidden bg-slate-950 font-ui">
      {screen === 'splash' && (
        <LoginAndLoader onEnterLobby={handleEnterLobby} />
      )}

      {screen === 'lobby' && (
        <>
          <Lobby
            progress={progress}
            playerName={playerName}
            onOpenStages={() => {
              soundManager.playClick();
              setModal(null);
              setScreen('stages');
            }}
            onOpenGarage={() => {
              soundManager.playClick();
              setModal(null);
              setScreen('garage');
            }}
            onOpenMissiles={() => {
              soundManager.playClick();
              setModal(null);
              setScreen('missiles');
            }}
            onOpenSettings={() => handleOpenModal('settings')}
            onStartBattle={() => handleLaunchBattle()}
            onPrefetch={handlePrefetchScreen}
          />

          {modal === 'settings' && (
            <SettingsModal
              settings={progress.settings}
              onToggleMusic={handleToggleMusic}
              onToggleSfx={handleToggleSfx}
              onResetProgress={handleResetProgress}
              onClose={handleCloseModal}
            />
          )}
        </>
      )}

      {screen === 'stages' && (
        <Suspense fallback={<div className="flex h-dvh w-screen items-center justify-center bg-slate-950 font-cartoon text-amber-300 text-xl tracking-widest uppercase">Loading Stages...</div>}>
          <StagesScreen
            progress={progress}
            onSelectStageLevel={handleSelectStageLevel}
            onBackToLobby={() => {
              soundManager.playClick();
              setScreen('lobby');
            }}
          />
        </Suspense>
      )}

      {screen === 'garage' && (
        <Suspense fallback={<div className="flex h-dvh w-screen items-center justify-center bg-slate-950 font-cartoon text-amber-300 text-xl tracking-widest uppercase">Loading Tankers...</div>}>
          <TankersGarage
            progress={progress}
            onSelectTank={handleSelectTank}
            onUnlockTank={handleUnlockTank}
            onUpgradeTank={handleUpgradeTank}
            onBackToLobby={() => {
              soundManager.playClick();
              setScreen('lobby');
            }}
          />
        </Suspense>
      )}

      {screen === 'missiles' && (
        <Suspense fallback={<div className="flex h-dvh w-screen items-center justify-center bg-slate-950 font-cartoon text-amber-300 text-xl tracking-widest uppercase">Loading Missiles...</div>}>
          <MissilesPage
            progress={progress}
            onToggleEquipMissile={handleToggleEquipMissile}
            onUnlockMissile={handleUnlockMissile}
            onBackToLobby={() => {
              soundManager.playClick();
              setScreen('lobby');
            }}
          />
        </Suspense>
      )}

      {screen === 'game' && (
        <Suspense fallback={<div className="flex h-dvh w-screen items-center justify-center bg-slate-950 font-cartoon text-cyan-300 text-xl tracking-widest uppercase">Deploying Battle...</div>}>
          <GameCanvas
            key={`${activeMatch.stageId}-${activeMatch.levelNumber}-${activeMatch.nonce}`}
            progress={progress}
            stageId={activeMatch.stageId}
            levelNumber={activeMatch.levelNumber}
            onWinLevel={handleWinLevel}
            onExitLobby={() => {
              soundManager.playClick();
              soundManager.startLobbyMusic();
              setScreen('lobby');
            }}
            onPlayNextLevel={handlePlayNextLevel}
            onToggleMusic={handleToggleMusic}
            onToggleSfx={handleToggleSfx}
          />
        </Suspense>
      )}

      {/* 1-Tap Auto-Fullscreen & Landscape Rotation Prompt on mobile portrait screens */}
      <div
        className={`rotate-prompt ${rotateDismissed ? 'dismissed' : ''} fixed inset-0 z-[100] bg-slate-950/96 flex-col items-center justify-center text-center p-6 gap-4`}
      >
        <div className="w-20 h-20 rounded-3xl bg-amber-400/15 border-[3px] border-amber-400 flex items-center justify-center shadow-[0_0_28px_rgba(251,191,36,0.35)]">
          <Smartphone className="w-11 h-11 text-amber-300 rotate-phone-anim" strokeWidth={2.4} />
        </div>
        <h2 className="font-display text-2xl sm:text-3xl text-amber-300 leading-tight">
          Go Fullscreen Landscape
        </h2>
        <p className="text-xs sm:text-sm text-sky-100 max-w-xs font-semibold leading-relaxed">
          Tap below to hide the browser bar and auto-rotate into full-screen landscape — even if Auto-Rotate is turned off!
        </p>
        <button
          type="button"
          onClick={handleEnterLandscape}
          className="arcade-btn mt-1 flex items-center justify-center gap-2 rounded-2xl border-[3px] border-black border-b-[6px] bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-6 py-3.5 font-display text-base text-slate-950 uppercase tracking-wider shadow-[0_8px_24px_rgba(245,158,11,0.45)] cursor-pointer active:translate-y-0.5"
        >
          <Maximize2 className="w-5 h-5" strokeWidth={2.8} />
          Play Fullscreen
        </button>
        {rotateTip && (
          <p className="text-[11px] text-amber-200/95 max-w-xs font-semibold leading-snug bg-amber-500/10 border border-amber-400/35 rounded-xl px-3 py-2">
            {rotateTip}
          </p>
        )}
        <button
          type="button"
          onClick={() => setRotateDismissed(true)}
          className="mt-1 text-xs font-bold text-slate-400 underline underline-offset-4 hover:text-slate-200 cursor-pointer"
        >
          Continue without rotating
        </button>
      </div>
    </div>
    </GameErrorBoundary>
  );
}
