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

  function setProjectActionButtonsDisabled(disabled) {
    const ids = [
      'firstNewProjectBtn',
      'firstOpenProjectBtn',
      'firstExampleBtn',
      'newProjectBtn',
      'openExistingBtn',
      'deployExampleBtn',
      'confirmNewProjectBtn',
    ];
    for (const id of ids) {
      const el = $(id);
      if (el) el.disabled = disabled;
    }
  }

  function openNewProjectPrompt() {
    const form = $('newProjectForm');
    form.classList.remove('hidden');
    const input = $('newProjectNameInput');
    input.value = '';
    input.focus();
  }

  function closeNewProjectPrompt() {
    $('newProjectForm').classList.add('hidden');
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
      const hasProject = Boolean(st.hasActiveProject && st.dataDir);
      const projectCard = $('projectCard');
      const noProjectState = $('noProjectState');
      const activeProjectState = $('activeProjectState');
      const projectBadge = $('projectBadge');

      if (hasProject) {
        projectCard.classList.remove('card-highlight');
        noProjectState.classList.add('hidden');
        activeProjectState.classList.remove('hidden');
        const label = st.projectName || 'Active Project';
        const pageLabel = `${st.pageCount || 0} ${st.pageCount === 1 ? 'page' : 'pages'}`;
        projectBadge.textContent = `${label} · ${pageLabel}`;
        projectBadge.className = 'kv-value ok-text';
        $('projectFolderPath').textContent = st.dataDir;
      } else {
        projectCard.classList.add('card-highlight');
        activeProjectState.classList.add('hidden');
        noProjectState.classList.remove('hidden');
        projectBadge.textContent = 'No Project Open';
        projectBadge.className = 'kv-value warn-text';
      }

      setProjectActionButtonsDisabled(Boolean(st.dataDirLocked));

      const lockBadge = $('accessLockBadge');
      if (!st.allowExternalAccess) {
        lockBadge.textContent = 'Localhost Only';
        lockBadge.className = 'kv-value ok-text';
      } else if (st.passwordProtected) {
        lockBadge.textContent = 'LAN Enabled · Password Protected';
        lockBadge.className = 'kv-value ok-text';
      } else {
        lockBadge.textContent = 'LAN Enabled · Open Network';
        lockBadge.className = 'kv-value warn-text';
      }

      if (st.defaultTheme && $('defaultThemeSelect')) {
        $('defaultThemeSelect').value = st.defaultTheme;
      }

      const ai = st.ai || {};
      $('aiProviderText').textContent = ai.providerLabel || 'Google Gemini';
      const keyBadge = $('aiKeyBadge');
      keyBadge.textContent = ai.configured ? 'Key Configured' : 'Not Detected Yet';
      keyBadge.className = `kv-value ${ai.configured ? 'ok-text' : 'warn-text'}`;
      $('envFilePath').textContent = st.envFilePath || '.env';

      const modelSelect = $('defaultAiModelSelect');
      if (modelSelect) {
        const models = Array.isArray(ai.availableModels) && ai.availableModels.length > 0
          ? ai.availableModels
          : [{ id: ai.model || 'gemini-4-hydrogen', label: ai.model || 'Gemini 4 Flash' }];
        const activeModel = ai.model || models[0].id;
        modelSelect.textContent = '';
        for (const m of models) {
          const opt = document.createElement('option');
          opt.value = m.id;
          opt.textContent = m.label === m.id ? m.id : `${m.label} (${m.id})`;
          modelSelect.appendChild(opt);
        }
        modelSelect.value = activeModel;
      }
    }

    const prefs = payload.prefs || {};
    $('prefMinimizeToTray').checked = prefs.minimizeToTray !== false;
    $('prefOpenBrowser').checked = Boolean(prefs.openBrowserOnStartup);
    $('prefStartOnLogin').checked = Boolean(prefs.startOnLogin);
    $('prefAllowExternalAccess').checked = Boolean(prefs.allowExternalAccess);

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
          showNotice(notice, `Codexia is up to date (v${upd.currentVersion || '1.3'}).`, true);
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

  async function handleCreateNewProject() {
    setProjectActionButtonsDisabled(true);
    try {
      const name = $('newProjectNameInput').value.trim();
      const res = await api.createNewProject(name);
      if (res?.payload) renderPayload(res.payload);
      if (res?.error) {
        showNotice($('folderNotice'), res.error, false);
      } else if (res && !res.canceled) {
        closeNewProjectPrompt();
        showNotice(
          $('folderNotice'),
          'New blank project created and loaded! Click "Open Wiki in Browser" to start writing.',
          true
        );
      }
    } catch (err) {
      showNotice(
        $('folderNotice'),
        err instanceof Error ? err.message : 'Unable to create new project.',
        false
      );
    } finally {
      await refreshStatus();
    }
  }

  async function handleOpenExistingProject() {
    closeNewProjectPrompt();
    setProjectActionButtonsDisabled(true);
    try {
      const res = await api.openExistingProject();
      if (res?.payload) renderPayload(res.payload);
      if (res?.error) {
        showNotice($('folderNotice'), res.error, false);
      } else if (res && !res.canceled) {
        showNotice(
          $('folderNotice'),
          'Project opened! Click "Open Wiki in Browser" (or focus your open browser tab) to view it.',
          true
        );
      }
    } catch (err) {
      showNotice(
        $('folderNotice'),
        err instanceof Error ? err.message : 'Unable to open project folder.',
        false
      );
    } finally {
      await refreshStatus();
    }
  }

  async function handleDeployExampleProject() {
    closeNewProjectPrompt();
    setProjectActionButtonsDisabled(true);
    try {
      const res = await api.deployExampleProject();
      if (res?.payload) renderPayload(res.payload);
      if (res?.error) {
        showNotice($('folderNotice'), res.error, false);
      } else if (res && !res.canceled) {
        showNotice(
          $('folderNotice'),
          'Example project (Aethelgard Codex) deployed and loaded! Click "Open Wiki in Browser" to explore it.',
          true
        );
      }
    } catch (err) {
      showNotice(
        $('folderNotice'),
        err instanceof Error ? err.message : 'Unable to deploy example project.',
        false
      );
    } finally {
      await refreshStatus();
    }
  }

  $('openBrowserBtn').addEventListener('click', () => {
    void api.openBrowser();
  });

  $('copyLocalBtn').addEventListener('click', async () => {
    await api.copyText(currentLocalUrl);
    flashButton($('copyLocalBtn'), 'Copied');
  });

  $('firstNewProjectBtn').addEventListener('click', openNewProjectPrompt);
  $('newProjectBtn').addEventListener('click', openNewProjectPrompt);
  $('cancelNewProjectBtn').addEventListener('click', closeNewProjectPrompt);
  $('confirmNewProjectBtn').addEventListener('click', () => {
    void handleCreateNewProject();
  });
  $('newProjectNameInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleCreateNewProject();
    } else if (e.key === 'Escape') {
      closeNewProjectPrompt();
    }
  });

  $('firstOpenProjectBtn').addEventListener('click', () => {
    void handleOpenExistingProject();
  });
  $('openExistingBtn').addEventListener('click', () => {
    void handleOpenExistingProject();
  });

  $('firstExampleBtn').addEventListener('click', () => {
    void handleDeployExampleProject();
  });
  $('deployExampleBtn').addEventListener('click', () => {
    void handleDeployExampleProject();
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

  $('prefAllowExternalAccess').addEventListener('change', async (e) => {
    const checkbox = e.target;
    const allow = Boolean(checkbox.checked);
    checkbox.disabled = true;
    try {
      const payload = await api.updatePrefs({ allowExternalAccess: allow });
      renderPayload(payload);
      showNotice(
        $('networkNotice'),
        allow
          ? 'External / LAN access enabled (listening on 0.0.0.0). Set APP_PASSWORD in .env if sharing beyond trusted devices.'
          : 'External access disabled — server is now bound strictly to localhost (127.0.0.1).',
        true
      );
    } catch (err) {
      showNotice(
        $('networkNotice'),
        err instanceof Error ? err.message : 'Unable to switch network binding.',
        false
      );
      await refreshStatus();
    } finally {
      checkbox.disabled = false;
    }
  });

  $('defaultThemeSelect').addEventListener('change', async (e) => {
    const theme = e.target.value;
    const payload = await api.setDefaultTheme(theme);
    renderPayload(payload);
  });

  $('defaultAiModelSelect').addEventListener('change', async (e) => {
    const model = e.target.value;
    try {
      const payload = await api.setDefaultAiModel(model);
      renderPayload(payload);
      showNotice($('envNotice'), `Default AI model set to ${model}.`, true);
    } catch (err) {
      showNotice(
        $('envNotice'),
        err instanceof Error ? err.message : 'Unable to update default AI model.',
        false
      );
      await refreshStatus();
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
        showNotice(notice, `Codexia is up to date (v${upd?.currentVersion || '1.3'}).`, true);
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
