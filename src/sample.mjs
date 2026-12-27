/** Made-up sessions for the demo, the screenshots and the tests. */
export function samples(now = Date.now() / 1000) {
  const base = { model: { display_name: "Opus 5.6" }, effort: { level: "high" }, workspace: { current_dir: "/code/rocketship" } };
  const git = { branch: "main", ahead: 0, behind: 0, staged: 0, changed: 0, untracked: 0, conflicts: 0 };
  const M = 1e6;
  return {
    calm: {
      title: "Not cooked",
      d: { ...base, context_window: { context_window_size: 1e6, used_percentage: 23, total_input_tokens: 92000 }, prompt_cache: { warm: true, ttl: "1h", expires_at: now + 2500 } },
      facts: { git, session: { all: 4.3 * M, out: 53000, hit: 4 * M, working: 0, bytes: 7.1e6, read: 7.1e6 },
        limits: { seven_day: { used_percentage: 38, resets_at: now + 3 * 86400 }, five_hour: { used_percentage: 20, resets_at: now + 7300 } } },
    },
    busy: {
      title: "Getting cooked",
      d: { ...base, context_window: { context_window_size: 1e6, used_percentage: 74, total_input_tokens: 296000 }, pr: { number: 128, review_state: "approved" }, prompt_cache: { warm: true, ttl: "1h", expires_at: now + 3500 } },
      facts: { git: { ...git, branch: "feat/warp-drive", ahead: 2, staged: 3, changed: 5, untracked: 1 },
        session: { all: 48.2 * M, out: 312000, hit: 45.1 * M, working: 3, bytes: 43e6, read: 43e6 },
        limits: { seven_day: { used_percentage: 64, resets_at: now + 3.4 * 86400 }, five_hour: { used_percentage: 68, resets_at: now + 7900 } } },
    },
    cooked: {
      title: "Cooked",
      d: { ...base, context_window: { context_window_size: 1e6, used_percentage: 91, total_input_tokens: 364000 }, prompt_cache: { warm: true, expires_at: now + 200 } },
      facts: { git: { ...git, branch: "hotfix", changed: 2 }, session: { all: 77.9 * M, out: 791000, hit: 70.1 * M, working: 0, bytes: 1.04e9, read: 1.04e9 },
        limits: { seven_day: { used_percentage: 88, resets_at: now + 1.6 * 86400 }, five_hour: { used_percentage: 100, resets_at: now + 2500 } } },
    },
  };
}
