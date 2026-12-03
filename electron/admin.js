(function () {
  const api = window.codexiaAdmin;
  if (!api) return;

  const $ = (id) => document.getElementById(id);

  let currentLocalUrl = 'http://localhost:3000';

  function showNotice(el, text, isOk) {
    if (!el) return;
    el.textContent = text;
    el.className = `notice ${isOk ? 'ok-text' : 'warn-text'}`;
    el.classList.remove('hidden');
  }

  function flashButton(btn, tempText) {
    const orig = btn.textContent;
    btn.textContent = tempText;
    setTimeout(() => {
      btn.textContent = orig;
    }, 1500);
  }

  function renderPayload(payload) {
    if (!payload) return;

    currentLocalUrl = payload.localUrl || `http://localhost:${payload.port || 3000}`;
    $('serverStatusText').textContent = `Running on port ${payload.port || 3000}`;
    $('localUrlText').textContent = currentLocalUrl;

    const lanContainer = $('lanUrlContainer');
    const lanList = $('lanUrlList');
    lanList.textContent = '';
    if (Array.isArray(payload.lanUrls) && payload.lanUrls.length > 0) {
      lanContainer.classList.remove('hidden');
      for (const url of payload.lanUrls) {
        const row = document.createElement('div');
        row.className = 'url-row';

        const box = document.createElement('div');
        box.className = 'mono-box';
        box.textContent = url;

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn-sm';
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', async () => {
          await api.copyText(url);
          flashButton(copyBtn, 'Copied');
        });

        row.appendChild(box);
        row.appendChild(copyBtn);
        lanList.appendChild(row);
      }
    } else {
      lanContainer.classList.add('hidden');
    }

    const st = payload.status;
    if (st) {
      $('projectFolderPath').textContent = st.dataDir || '—';
      $('pageCountBadge').textContent = `${st.pageCount || 0} ${st.pageCount === 1 ? 'page' : 'pages'}`;
      $('pickFolderBtn').disabled = Boolean(st.dataDirLocked);

      const lockBadge = $('accessLockBadge');
      lockBadge.textContent = st.passwordProtected ? 'Password Protected' : 'Open Local Access';
      lockBadge.className = `kv-value ${st.passwordProtected ? 'ok-text' : ''}`;

      const ai = st.ai || {};
      $('aiProviderText').textContent = `${ai.providerLabel || 'Google Gemini'} · ${ai.model || ''}`;
      const keyBadge = $('aiKeyBadge');
      keyBadge.textContent = ai.configured ? 'Key Configured' : 'Not Detected Yet';
      keyBadge.className = `kv-value ${ai.configured ? 'ok-text' : 'warn-text'}`;
      $('envFilePath').textContent = st.envFilePath || '.env';
    }

    const prefs = payload.prefs || {};
    $('prefMinimizeToTray').checked = prefs.minimizeToTray !== false;
    $('prefOpenBrowser').checked = prefs.openBrowserOnStartup !== false;
    $('prefStartOnLogin').checked = Boolean(prefs.startOnLogin);

    const loginRow = $('loginItemRow');
    if (payload.supportsLoginItem) {
      loginRow.classList.remove('hidden');
    } else {
      loginRow.classList.add('hidden');
    }

    const upd = payload.update;
    if (upd) {
      if (upd.currentVersion) {
        $('appVersionText').textContent = `v${upd.currentVersion}`;
      }
      const banner = $('updateBanner');
      if (upd.updateAvailable && upd.latestVersion) {
        $('updateBannerText').textContent = `Update v${upd.latestVersion} is available!`;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }

      const notice = $('updateStatusNotice');
      if (upd.lastCheckManual) {
        if (upd.checking) {
          showNotice(notice, 'Checking GitHub Releases for updates…', true);
        } else if (upd.updateAvailable && upd.latestVersion) {
          showNotice(
            notice,
            `New version v${upd.latestVersion} is ready to download (installed: v${upd.currentVersion}).`,
            true
          );
        } else if (upd.error) {
          showNotice(notice, upd.error, false);
        } else if (upd.checkedAt) {
          showNotice(notice, `Codexia is up to date (v${upd.currentVersion || '1.0.0'}).`, true);
        }
      }
    }
  }

  async function refreshStatus() {
    try {
      const payload = await api.getStatus();
      renderPayload(payload);
    } catch {
      $('serverStatusText').textContent = 'Unable to query server status';
    }
  }

  $('openBrowserBtn').addEventListener('click', () => {
    void api.openBrowser();
  });

  $('copyLocalBtn').addEventListener('click', async () => {
    await api.copyText(currentLocalUrl);
    flashButton($('copyLocalBtn'), 'Copied');
  });

  $('pickFolderBtn').addEventListener('click', async () => {
    const btn = $('pickFolderBtn');
    btn.disabled = true;
    try {
      const res = await api.pickProjectFolder();
      if (res?.payload) renderPayload(res.payload);
      if (res && !res.canceled) {
        showNotice($('folderNotice'), 'Project folder updated. Refresh your browser tab to view it.', true);
      }
    } catch (err) {
      showNotice(
        $('folderNotice'),
        err instanceof Error ? err.message : 'Unable to switch project folder.',
        false
      );
    } finally {
      btn.disabled = false;
    }
  });

  $('openFolderBtn').addEventListener('click', () => {
    void api.openProjectFolder();
  });

  $('openEnvBtn').addEventListener('click', () => {
    void api.openEnvFolder();
  });

  $('reloadEnvBtn').addEventListener('click', async () => {
    const btn = $('reloadEnvBtn');
    btn.disabled = true;
    try {
      const payload = await api.reloadEnv();
      renderPayload(payload);
      if (payload?.status?.ai?.configured) {
        showNotice(
          $('envNotice'),
          `Reloaded .env — ${payload.status.ai.providerLabel} is ready.`,
          true
        );
      } else {
        showNotice(
          $('envNotice'),
          'Reloaded .env, but no API key was found yet. Ensure the file is named ".env" (not ".env.txt") and has GEMINI_API_KEY=... with no leading #.',
          false
        );
      }
    } catch (err) {
      showNotice(
        $('envNotice'),
        err instanceof Error ? err.message : 'Failed to reload .env.',
        false
      );
    } finally {
      btn.disabled = false;
    }
  });

  $('prefMinimizeToTray').addEventListener('change', async (e) => {
    const payload = await api.updatePrefs({ minimizeToTray: Boolean(e.target.checked) });
    renderPayload(payload);
  });

  $('prefOpenBrowser').addEventListener('change', async (e) => {
    const payload = await api.updatePrefs({ openBrowserOnStartup: Boolean(e.target.checked) });
    renderPayload(payload);
  });

  $('prefStartOnLogin').addEventListener('change', async (e) => {
    const payload = await api.updatePrefs({ startOnLogin: Boolean(e.target.checked) });
    renderPayload(payload);
  });

  $('checkUpdatesBtn').addEventListener('click', async () => {
    const btn = $('checkUpdatesBtn');
    const notice = $('updateStatusNotice');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    try {
      const payload = await api.checkUpdates();
      renderPayload(payload);
      const upd = payload?.update;
      if (upd?.updateAvailable && upd.latestVersion) {
        showNotice(
          notice,
          `New version v${upd.latestVersion} is ready to download (installed: v${upd.currentVersion}).`,
          true
        );
      } else if (upd?.error) {
        showNotice(notice, upd.error, false);
      } else {
        showNotice(notice, `Codexia is up to date (v${upd?.currentVersion || '1.0.0'}).`, true);
      }
    } catch {
      showNotice(notice, 'Could not check GitHub Releases right now.', false);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Check for Updates';
    }
  });

  $('downloadUpdateBtn').addEventListener('click', () => {
    void api.openReleasePage();
  });

  $('hideToTrayBtn').addEventListener('click', () => {
    void api.hideToTray();
  });

  $('quitBtn').addEventListener('click', () => {
    void api.quit();
  });

  api.onRefresh(() => {
    void refreshStatus();
  });

  void refreshStatus();
})();
