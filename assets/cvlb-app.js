(() => {
  'use strict';

  const SHEET_ID = '15OrdCypnctxWTfRQXT_svkw5tFcxDORaBUkv1HMi4zM';
  const GIDS = {
    veiculos: '0',
    motoristas: '263375642',
  };
  const REFRESH_MS = 20 * 60 * 1000;
  const NO_STATUS = 'Não informado';

  const container = document.querySelector('body > .min-h-screen > .mx-auto');
  if (!container) return;

  const fallbackVeiculos = extractFallbackVehicles();

  const initialParams = new URLSearchParams(window.location.search);
  const state = {
    aba: parseTab(initialParams.get('aba')),
    placa: initialParams.get('placa') || '',
    cpf: initialParams.get('cpf') || '',
    texto: initialParams.get('texto') || '',
    transp: (initialParams.get('transp') || '').toUpperCase(),
    status: initialParams.get('status') || '',
  };

  let data = null;
  let loading = false;
  let error = '';

  const INPUT_CLASS = 'w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-hidden focus:border-ring';
  const LABEL_CLASS = 'mb-1 block text-xs font-semibold uppercase text-muted-foreground';
  const TH_CLASS = 'whitespace-nowrap border-b border-border bg-muted px-4 py-3 text-xs uppercase text-muted-foreground';
  const TD_CLASS = 'border-b border-border px-4 py-3 text-sm';

  function parseTab(value) {
    return value === 'motoristas' || value === 'transportadoras' ? value : 'placas';
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clean(value) {
    return String(value ?? '')
      .replace(/\u00a0/g, ' ')
      .trim();
  }

  function normalizeKey(value) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
  }

  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];

      if (inQuotes) {
        if (char === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += char;
        }
      } else if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        row.push(field);
        field = '';
      } else if (char === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (char !== '\r') {
        field += char;
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    return rows;
  }

  function isBlankRow(row) {
    return !row || row.every((cell) => !clean(cell));
  }

  function findColumn(keys, names) {
    return keys.findIndex((key) => names.includes(key));
  }

  function parseVeiculos(csv) {
    const rows = parseCSV(csv);
    const headerIndex = rows.findIndex((row) => {
      const keys = row.map(normalizeKey);
      return keys.includes('placa') && keys.some((key) => key === 'transportadora' || key === 'transportador');
    });

    if (headerIndex < 0) {
      throw new Error('Cabeçalho da aba Placa não encontrado.');
    }

    const keys = rows[headerIndex].map(normalizeKey);
    const iTransportadora = findColumn(keys, ['transportadora', 'transportador']);
    const iPlaca = findColumn(keys, ['placa']);
    const iOperacao = findColumn(keys, ['operacaofora', 'operacao']);
    const iTipo = findColumn(keys, ['tipoveiculo', 'tipo']);
    const iStatus = findColumn(keys, ['status']);

    if (iTransportadora < 0 || iPlaca < 0) {
      throw new Error('Colunas obrigatórias da aba Placa não encontradas.');
    }

    const veiculos = [];
    for (let r = headerIndex + 1; r < rows.length; r += 1) {
      const row = rows[r];
      if (isBlankRow(row)) continue;

      const placa = clean(row[iPlaca]).toUpperCase();
      const transportadora = clean(row[iTransportadora]).toUpperCase();
      if (!placa && !transportadora) continue;

      veiculos.push({
        placa,
        transportadora,
        tipo: clean(row[iTipo]),
        operacao: clean(row[iOperacao]),
        status: (iStatus >= 0 && clean(row[iStatus])) || NO_STATUS,
      });
    }

    return veiculos;
  }

  function parseMotoristas(csv) {
    const rows = parseCSV(csv);
    const headerIndex = rows.findIndex((row) => {
      const keys = row.map(normalizeKey);
      return keys.some((key) => key === 'motoristas' || key === 'motorista' || key === 'nome')
        && keys.includes('status')
        && keys.some((key) => key === 'cpfrg' || key === 'cpf');
    });

    if (headerIndex < 0) {
      throw new Error('Cabeçalho da aba Dados Cadastrais não encontrado.');
    }

    const keys = rows[headerIndex].map(normalizeKey);
    const iTransportadora = findColumn(keys, ['transportador', 'transportadora']);
    const iNome = findColumn(keys, ['motoristas', 'motorista', 'nome']);
    const iCpf = findColumn(keys, ['cpfrg', 'cpf']);
    const iStatus = findColumn(keys, ['status']);

    if (iNome < 0) {
      throw new Error('Colunas obrigatórias da aba Dados Cadastrais não encontradas.');
    }

    const motoristas = [];
    for (let r = headerIndex + 1; r < rows.length; r += 1) {
      const row = rows[r];
      if (isBlankRow(row)) continue;

      const nome = clean(row[iNome]);
      const transportadora = clean(row[iTransportadora]).toUpperCase();
      const cpf = clean(row[iCpf]);
      if (!nome && !cpf) continue;

      motoristas.push({
        nome,
        transportadora,
        cpf,
        status: (iStatus >= 0 && clean(row[iStatus])) || NO_STATUS,
      });
    }

    return motoristas;
  }

  function extractFallbackVehicles() {
    const rows = Array.from(document.querySelectorAll('#informacoes tbody tr'));
    const veiculos = [];

    for (const tr of rows) {
      const cells = tr.querySelectorAll('td');
      if (cells.length < 4) continue;

      const placa = clean(cells[0].textContent).toUpperCase();
      const transportadora = clean(cells[1].textContent).toUpperCase();
      if (!placa && !transportadora) continue;

      veiculos.push({
        placa,
        transportadora,
        tipo: clean(cells[2].textContent),
        operacao: clean(cells[3].textContent),
        status: NO_STATUS,
      });
    }

    return veiculos;
  }

  async function fetchCSV(gid) {
    const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`A planilha respondeu HTTP ${response.status}.`);
    }
    return response.text();
  }

  async function refresh() {
    if (loading) return;

    loading = true;
    error = '';
    render();

    try {
      const [veiculosCsv, motoristasCsv] = await Promise.all([
        fetchCSV(GIDS.veiculos),
        fetchCSV(GIDS.motoristas),
      ]);

      const veiculos = parseVeiculos(veiculosCsv);
      const motoristas = parseMotoristas(motoristasCsv);

      if (!veiculos.length) {
        throw new Error('A aba Placa não retornou registros.');
      }

      data = {
        veiculos,
        motoristas,
        atualizadoEm: new Date().toISOString(),
      };
    } catch (err) {
      if (!data) {
        data = {
          veiculos: fallbackVeiculos.slice(),
          motoristas: [],
          atualizadoEm: null,
        };
        error = 'Não foi possível conectar à planilha agora. Exibindo os dados do último snapshot salvo.';
      } else {
        error = 'Não foi possível atualizar os dados agora. Exibindo a última leitura.';
      }
      if (typeof console !== 'undefined' && console.error) {
        console.error('[Controle de Frota] Erro ao carregar a planilha:', err);
      }
    } finally {
      loading = false;
      render();
    }
  }

  function normalizePlate(value) {
    return String(value ?? '').replace(/[^a-z0-9]/gi, '').toUpperCase();
  }

  function normalizeCpf(value) {
    return String(value ?? '').replace(/\D/g, '');
  }

  function matchesVehicle(veiculo, search) {
    const placaQuery = normalizePlate(search.placa);
    const textoQuery = search.texto.trim().toUpperCase();

    if (search.placa.trim() && (!placaQuery || !normalizePlate(veiculo.placa).includes(placaQuery))) {
      return false;
    }
    if (search.transp && veiculo.transportadora.toUpperCase() !== search.transp) {
      return false;
    }
    if (search.status && veiculo.status !== search.status) {
      return false;
    }
    if (textoQuery && !(
      veiculo.transportadora.toUpperCase().includes(textoQuery)
      || String(veiculo.tipo || '').toUpperCase().includes(textoQuery)
    )) {
      return false;
    }
    return true;
  }

  function matchesDriver(motorista, search) {
    const cpfQuery = normalizeCpf(search.cpf);
    const textoQuery = search.texto.trim().toUpperCase();

    if (search.cpf.trim() && (!cpfQuery || !normalizeCpf(motorista.cpf).includes(cpfQuery))) {
      return false;
    }
    if (search.transp && motorista.transportadora.toUpperCase() !== search.transp) {
      return false;
    }
    if (search.status && motorista.status !== search.status) {
      return false;
    }
    if (textoQuery && !(
      motorista.transportadora.toUpperCase().includes(textoQuery)
      || String(motorista.nome || '').toUpperCase().includes(textoQuery)
    )) {
      return false;
    }
    return true;
  }

  function uniqueSorted(items, field) {
    return Array.from(new Set(
      items
        .map((item) => item[field])
        .filter(Boolean),
    )).sort();
  }

  function normalizeSelection() {
    if (!data || state.aba === 'transportadoras') return false;

    const list = state.aba === 'motoristas' ? data.motoristas : data.veiculos;
    const transportadoras = uniqueSorted(list, 'transportadora');
    const statuses = uniqueSorted(list, 'status');
    let changed = false;

    if (state.transp && !transportadoras.includes(state.transp)) {
      state.transp = '';
      changed = true;
    }
    if (state.status && !statuses.includes(state.status)) {
      state.status = '';
      changed = true;
    }

    return changed;
  }

  function buildResumo(dataset) {
    const mapa = new Map();

    function registrar(nome) {
      const chave = clean(nome).toUpperCase();
      if (!chave) return null;
      if (!mapa.has(chave)) {
        mapa.set(chave, { transportadora: chave, veiculos: 0, motoristas: 0 });
      }
      return mapa.get(chave);
    }

    if (dataset && Array.isArray(dataset.veiculos)) {
      for (const veiculo of dataset.veiculos) {
        const item = registrar(veiculo.transportadora);
        if (item) item.veiculos += 1;
      }
    }

    if (dataset && Array.isArray(dataset.motoristas)) {
      for (const motorista of dataset.motoristas) {
        const item = registrar(motorista.transportadora);
        if (item) item.motoristas += 1;
      }
    }

    return Array.from(mapa.values()).sort((a, b) => {
      if (a.transportadora < b.transportadora) return -1;
      if (a.transportadora > b.transportadora) return 1;
      return 0;
    });
  }

  function syncUrl() {
    const params = new URLSearchParams();
    if (state.aba !== 'placas') params.set('aba', state.aba);
    if (state.aba !== 'transportadoras') {
      if (state.placa) params.set('placa', state.placa);
      if (state.cpf) params.set('cpf', state.cpf);
      if (state.texto) params.set('texto', state.texto);
      if (state.transp) params.set('transp', state.transp);
      if (state.status) params.set('status', state.status);
    }

    const query = params.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    try {
      window.history.replaceState(null, '', url);
    } catch (_) {
      // Ignora ambientes que bloqueiam alteração de URL (ex.: file:// restrito).
    }
  }

  function formatTime(isoDate) {
    if (!isoDate) return '-';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return '-';
    try {
      return date.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    } catch (_) {
      return date.toLocaleTimeString('pt-BR');
    }
  }

  function formatCount(value) {
    return Number(value || 0).toLocaleString('pt-BR');
  }

  function render() {
    if (normalizeSelection()) {
      syncUrl();
    }

    const tab = state.aba;
    const isResumo = tab === 'transportadoras';
    if (isResumo) {
      syncUrl();
    }

    const activeList = data && !isResumo ? (tab === 'placas' ? data.veiculos : data.motoristas) : [];
    const transportadoras = uniqueSorted(activeList, 'transportadora');
    const statuses = uniqueSorted(activeList, 'status');
    const filtered = data && !isResumo
      ? (tab === 'placas'
        ? data.veiculos.filter((veiculo) => matchesVehicle(veiculo, state))
        : data.motoristas.filter((motorista) => matchesDriver(motorista, state)))
      : [];
    const resumo = data && isResumo ? buildResumo(data) : [];

    const activeElement = document.activeElement;
    let focus = null;
    if (activeElement && activeElement !== document.body && container.contains(activeElement) && activeElement.id) {
      focus = { id: activeElement.id };
      try {
        if (typeof activeElement.selectionStart === 'number') {
          focus.start = activeElement.selectionStart;
          focus.end = activeElement.selectionEnd;
        }
      } catch (_) {
        // Alguns tipos de input não expõem seleção.
      }
    }

    const transportadoraOptions = transportadoras.map((option) => (
      `<option value="${escapeHtml(option)}"${option === state.transp ? ' selected' : ''}>${escapeHtml(option)}</option>`
    )).join('');

    const statusOptions = statuses.map((option) => (
      `<option value="${escapeHtml(option)}"${option === state.status ? ' selected' : ''}>${escapeHtml(option)}</option>`
    )).join('');

    const firstFilter = tab === 'placas'
      ? `<div>
          <label class="${LABEL_CLASS}" for="placa">Placa do veículo</label>
          <input id="placa" class="${INPUT_CLASS}" placeholder="Ex: LSD2B07" value="${escapeHtml(state.placa)}" autocomplete="off" spellcheck="false">
        </div>`
      : tab === 'motoristas'
        ? `<div>
          <label class="${LABEL_CLASS}" for="cpf">CPF</label>
          <input id="cpf" class="${INPUT_CLASS}" inputmode="numeric" placeholder="Com ou sem pontos e traço" value="${escapeHtml(state.cpf)}" autocomplete="off">
        </div>`
        : '';

    const textoLabel = tab === 'placas' ? 'Transportadora ou tipo' : 'Nome ou transportadora';
    const columns = tab === 'placas'
      ? ['Placa', 'Transportadora', 'Tipo Veículo', 'Operação']
      : tab === 'motoristas'
        ? ['Motorista/Ajudante', 'Transportadora', 'CPF/RG', 'Status']
        : ['Transportadora', 'Veículos', 'Motoristas'];

    const driversUnavailable = Boolean(data && error && !data.motoristas.length);

    let rowsHtml;
    if (!data) {
      rowsHtml = `<tr><td colspan="${columns.length}" class="border-b border-border cvlb-empty">Carregando dados da planilha...</td></tr>`;
    } else if (isResumo) {
      if (!resumo.length) {
        rowsHtml = `<tr><td colspan="${columns.length}" class="border-b border-border cvlb-empty">Nenhuma transportadora encontrada.</td></tr>`;
      } else {
        const totalVeiculosResumo = resumo.reduce((soma, item) => soma + item.veiculos, 0);
        const totalMotoristasResumo = resumo.reduce((soma, item) => soma + item.motoristas, 0);

        rowsHtml = resumo.map((item) => `<tr class="hover:bg-muted">
          <td class="${TD_CLASS}">${escapeHtml(item.transportadora)}</td>
          <td class="${TD_CLASS} cvlb-num">${formatCount(item.veiculos)}</td>
          <td class="${TD_CLASS} cvlb-num">${formatCount(item.motoristas)}</td>
        </tr>`).join('');

        rowsHtml += `<tr class="cvlb-total-row">
          <td class="${TD_CLASS}">Total</td>
          <td class="${TD_CLASS} cvlb-num">${formatCount(totalVeiculosResumo)}</td>
          <td class="${TD_CLASS} cvlb-num">${driversUnavailable ? '—' : formatCount(totalMotoristasResumo)}</td>
        </tr>`;
      }
    } else if (!filtered.length) {
      rowsHtml = `<tr><td colspan="${columns.length}" class="border-b border-border cvlb-empty">Nenhum registro encontrado.</td></tr>`;
    } else if (tab === 'placas') {
      rowsHtml = filtered.map((veiculo) => `<tr class="hover:bg-muted">
        <td class="${TD_CLASS}">${escapeHtml(veiculo.placa)}</td>
        <td class="${TD_CLASS}">${escapeHtml(veiculo.transportadora)}</td>
        <td class="${TD_CLASS}">${escapeHtml(veiculo.tipo)}</td>
        <td class="${TD_CLASS}">${escapeHtml(veiculo.operacao)}</td>
      </tr>`).join('');
    } else {
      rowsHtml = filtered.map((motorista) => `<tr class="hover:bg-muted">
        <td class="${TD_CLASS}">${escapeHtml(motorista.nome)}</td>
        <td class="${TD_CLASS}">${escapeHtml(motorista.transportadora)}</td>
        <td class="${TD_CLASS}">${escapeHtml(motorista.cpf)}</td>
        <td class="${TD_CLASS}">${escapeHtml(motorista.status)}</td>
      </tr>`).join('');
    }

    const shownCount = isResumo ? resumo.length : filtered.length;
    const countLabel = data ? formatCount(shownCount) : '...';
    const countText = isResumo ? 'Transportadoras exibidas' : 'Linhas exibidas';
    const totalMotoristas = data
      ? (driversUnavailable ? '—' : formatCount(data.motoristas.length))
      : '...';
    const totalPlacas = data ? formatCount(data.veiculos.length) : '...';
    const isPlacas = tab === 'placas';
    const isMotoristas = tab === 'motoristas';

    const maxVeiculos = resumo.reduce((maior, item) => Math.max(maior, item.veiculos), 0);
    const carriersHtml = isResumo && data && resumo.length ? `
      <section class="cvlb-carrier-section" aria-label="Placas por transportadora">
        <h2 class="cvlb-carrier-title">Placas por transportadora</h2>
        <div class="cvlb-carrier-grid">
          ${resumo.map((item) => {
            const width = item.veiculos > 0 && maxVeiculos > 0
              ? Math.max(4, Math.round((item.veiculos / maxVeiculos) * 100))
              : 0;
            return `<div class="cvlb-carrier-card">
              <span class="cvlb-carrier-name">${escapeHtml(item.transportadora)}</span>
              <div class="cvlb-carrier-metric">
                <strong class="cvlb-carrier-count">${formatCount(item.veiculos)}</strong>
                <span class="cvlb-carrier-unit">placas</span>
              </div>
              <div class="cvlb-carrier-bar" aria-hidden="true"><span style="width:${width}%"></span></div>
            </div>`;
          }).join('')}
        </div>
      </section>
    ` : '';

    const filtersHtml = isResumo ? '' : `
      <div class="mb-5 grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
        ${firstFilter}
        <div>
          <label class="${LABEL_CLASS}" for="busca">${textoLabel}</label>
          <input id="busca" class="${INPUT_CLASS}" placeholder="Ex: João ou VUC" value="${escapeHtml(state.texto)}" autocomplete="off">
        </div>
        <div>
          <label class="${LABEL_CLASS}" for="transp">Transportadora</label>
          <select id="transp" class="${INPUT_CLASS}">
            <option value="">Todas</option>
            ${transportadoraOptions}
          </select>
        </div>
        <div>
          <label class="${LABEL_CLASS}" for="status">Status</label>
          <select id="status" class="${INPUT_CLASS}">
            <option value="">Todos</option>
            ${statusOptions}
          </select>
        </div>
        <div class="flex items-end">
          <button id="limpar" type="button" class="rounded-lg border border-border px-4 py-2 text-sm font-semibold">Limpar filtros</button>
        </div>
        <p class="text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">Cada aba consulta seus próprios dados, sem associar placas aos motoristas.</p>
      </div>
    `;

    container.innerHTML = `
      <header class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary px-6 py-5 text-primary-foreground">
        <div>
          <h1 class="text-xl font-semibold">Controle de Frota &amp; Liberação de Motoristas - Operação EDC</h1>
          <p class="text-sm opacity-85">Atualiza automaticamente a cada 20 minutos ou pelo botão ao lado</p>
        </div>
        <button id="btn-atualizar" type="button" class="rounded-lg bg-card px-4 py-2 font-semibold text-primary"${loading ? ' disabled' : ''}>${loading ? 'Atualizando...' : 'Atualizar Dados'}</button>
      </header>

      <section class="cvlb-kpis" aria-label="Indicadores da planilha">
        <div class="cvlb-kpi">
          <span class="cvlb-kpi-label">Motoristas cadastrados</span>
          <strong class="cvlb-kpi-value">${totalMotoristas}</strong>
          <span class="cvlb-kpi-hint">Total geral na planilha</span>
        </div>
        <div class="cvlb-kpi cvlb-kpi-veiculos">
          <span class="cvlb-kpi-label">Placas cadastradas</span>
          <strong class="cvlb-kpi-value">${totalPlacas}</strong>
          <span class="cvlb-kpi-hint">Total geral na planilha</span>
        </div>
      </section>

      <div class="mb-4 flex gap-2" role="tablist" aria-label="Informações da frota">
        <button type="button" role="tab" aria-selected="${isPlacas}" aria-controls="informacoes" id="aba-placas" class="rounded-lg px-4 py-2 font-semibold ${isPlacas ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground'}">Dados de placas</button>
        <button type="button" role="tab" aria-selected="${isMotoristas}" aria-controls="informacoes" id="aba-motoristas" class="rounded-lg px-4 py-2 font-semibold ${isMotoristas ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground'}">Dados de motoristas</button>
        <button type="button" role="tab" aria-selected="${isResumo}" aria-controls="informacoes" id="aba-transportadoras" class="rounded-lg px-4 py-2 font-semibold ${isResumo ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground'}">Por transportadora</button>
      </div>

      ${filtersHtml}

      ${error ? `<div class="cvlb-alert" role="status">${escapeHtml(error)}</div>` : ''}

      <div class="mb-4 flex flex-wrap gap-4 text-sm text-muted-foreground">
        <span>${countText}: <strong class="text-foreground">${countLabel}</strong></span>
        <span class="flex items-center gap-1.5"><span class="cvlb-dot"></span>Última leitura ${escapeHtml(formatTime(data && data.atualizadoEm))}</span>
      </div>

      ${carriersHtml}

      <div id="informacoes" role="tabpanel" aria-labelledby="aba-${tab}" class="overflow-x-auto rounded-xl border border-border bg-card shadow-xs">
        <table class="w-full border-collapse text-left">
          <thead>
            <tr>
              ${columns.map((column, index) => `<th class="${TH_CLASS}${isResumo && index > 0 ? ' cvlb-num' : ''}">${escapeHtml(column)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;

    if (focus) {
      const element = document.getElementById(focus.id);
      if (element && container.contains(element)) {
        try {
          element.focus({ preventScroll: true });
          if (typeof focus.start === 'number' && typeof element.setSelectionRange === 'function') {
            element.setSelectionRange(focus.start, focus.end);
          }
        } catch (_) {
          // Ignora falhas ao restaurar foco/seleção.
        }
      }
    }
  }

  function readStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    state.aba = parseTab(params.get('aba'));
    state.placa = params.get('placa') || '';
    state.cpf = params.get('cpf') || '';
    state.texto = params.get('texto') || '';
    state.transp = (params.get('transp') || '').toUpperCase();
    state.status = params.get('status') || '';
  }

  function handleInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.id === 'placa') {
      state.placa = target.value;
    } else if (target.id === 'cpf') {
      state.cpf = target.value;
    } else if (target.id === 'busca') {
      state.texto = target.value;
    } else {
      return;
    }

    syncUrl();
    render();
  }

  function handleChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.id === 'transp') {
      state.transp = target.value;
    } else if (target.id === 'status') {
      state.status = target.value;
    } else {
      return;
    }

    syncUrl();
    render();
  }

  function handleClick(event) {
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    if (!target || !container.contains(target)) return;

    if (target.id === 'btn-atualizar') {
      refresh();
    } else if (target.id === 'aba-placas') {
      state.aba = 'placas';
      state.status = '';
      syncUrl();
      render();
    } else if (target.id === 'aba-motoristas') {
      state.aba = 'motoristas';
      state.status = '';
      syncUrl();
      render();
    } else if (target.id === 'aba-transportadoras') {
      state.aba = 'transportadoras';
      state.status = '';
      syncUrl();
      render();
    } else if (target.id === 'limpar') {
      state.placa = '';
      state.cpf = '';
      state.texto = '';
      state.transp = '';
      state.status = '';
      syncUrl();
      render();
    }
  }

  container.addEventListener('input', handleInput);
  container.addEventListener('change', handleChange);
  container.addEventListener('click', handleClick);

  window.addEventListener('popstate', () => {
    readStateFromUrl();
    render();
  });

  refresh();

  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      refresh();
    }
  }, REFRESH_MS);
})();
