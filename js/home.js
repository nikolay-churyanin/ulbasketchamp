// home.js - обновленная версия с пьедесталом призеров
class HomePage {
    constructor(dataManager, ui) {
        this.dataManager = dataManager;
        this.ui = ui;
        this.matchesRenderer = new MatchesRenderer(dataManager);
        this.currentLeague = null;
        this.standingsSortBy = 'points';
        this.newsManager = new NewsManager(dataManager);
        
        // Сохраняем в глобальную область
        window.newsManager = this.newsManager;
        this.init();
    }

    init() {
        this.setupNavigation();
        this.setupLeagueSwitcher();
        this.setupStickyLeagueBar();
        this.setupCompactHeader();
        this.setupNewsFilter();
        this.updateLeagueIndicator('home');
        
        if (this.dataManager.ready) {
            this.dataManager.ready.then(async () => {
                this.setupSeasonSwitcher();
                this.setupLeagueFormatPopovers();
                this.setupShareCopyButtons();
                this.renderLeagueShell();
                await this.renderHomePage();
                this.applyDeepLink();
            }).catch(error => {
                console.error('Ошибка отрисовки сезона:', error);
                this.dataManager.hideLoading();
            });
        }
    }

    setupSeasonSwitcher() {
        const select = document.getElementById('season-select');
        if (!select) return;

        const seasons = this.dataManager.getSeasonList();
        select.innerHTML = seasons.map(season => {
            const archived = season.archived ? ' (архив)' : '';
            return `<option value="${season.id}">${season.label}${archived}</option>`;
        }).join('');
        select.value = this.dataManager.seasonId;

        select.addEventListener('change', async () => {
            try {
                const changed = await this.dataManager.switchSeason(select.value);
                if (changed) {
                    this.newsManager.newsCache = null;
                    await this.refreshAfterSeasonChange();
                } else {
                    select.value = this.dataManager.seasonId;
                }
            } catch (error) {
                console.error('Ошибка обновления сезона:', error);
                select.value = this.dataManager.seasonId;
            } finally {
                this.dataManager.hideLoading();
            }
        });

        this.updateSeasonChrome();
    }

    updateSeasonChrome() {
        const label = this.dataManager.getSeasonLabel();
        document.title = `Чемпионат по баскетболу — ${label}`;
    }

    async refreshAfterSeasonChange() {
        this.updateSeasonChrome();
        this.renderLeagueShell();
        await this.renderHomePage();

        const active = document.querySelector('.nav-link.active');
        const sectionId = this.resolveSectionId(active?.dataset.section || 'home');

        if (sectionId === 'news') {
            if (!this.dataManager.hasNews()) {
                this.openSection('home');
                return;
            }
            await this.newsManager.loadAndDisplayNews('news-container', this.newsManager.currentFilter || 'all');
            return;
        }
        if (sectionId === 'top-stats' && window.topStatsManager) {
            const leagues = this.dataManager.getLeaguesReadyForTopStats();
            if (!leagues.length) {
                this.openSection('home');
                return;
            }
            window.topStatsManager.syncLeagueFilters(leagues);
            window.topStatsManager.loadAndDisplayStats(window.topStatsManager.currentFilter);
            return;
        }
        if (sectionId.startsWith('league-')) {
            const league = this.dataManager.getLeagueBySectionId(sectionId);
            if (league) {
                this.currentLeague = league.id;
                this.renderLeaguePage(league.id);
            } else {
                this.openSection('home');
            }
        }
    }

    setupNavigation() {
        const nav = document.querySelector('.main-nav');
        nav?.addEventListener('click', (e) => {
            const link = e.target.closest('.nav-link');
            if (!link) return;
            e.preventDefault();
            this.openSection(link.dataset.section);
        });

        this.showSection('home');
    }

    setupShareCopyButtons() {
        document.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-share-copy]');
            if (!btn) return;
            e.preventDefault();
            const kind = btn.dataset.shareCopy;
            let url = '';
            if (kind === 'weekend') {
                url = BasketballUtils.weekendShareUrl();
            } else if (kind === 'team') {
                url = BasketballUtils.teamShareUrl(btn.dataset.shareLeague, btn.dataset.shareTeam);
            }
            if (!url) return;
            const ok = await BasketballUtils.copyText(url);
            btn.classList.remove('is-copied', 'is-copy-failed');
            btn.classList.add(ok ? 'is-copied' : 'is-copy-failed');
            clearTimeout(Number(btn.dataset.shareTimer));
            btn.dataset.shareTimer = String(setTimeout(() => {
                btn.classList.remove('is-copied', 'is-copy-failed');
            }, 1800));
        });
    }

    applyDeepLink() {
        const params = new URLSearchParams(window.location.search);
        const hash = decodeURIComponent(window.location.hash || '').replace(/^#\/?/, '');
        const hashParts = hash.split('/').filter(Boolean);
        let league = (params.get('league') || '').toUpperCase();
        let team = params.get('team');
        let upcoming = params.get('upcoming') === '1' || hashParts[0] === 'upcoming';

        if (hashParts.length === 2) {
            league = hashParts[0].toUpperCase();
            const match = this.dataManager.getTeamBySlug(hashParts[1], league);
            team = match?.name || team;
        }

        if (league && this.dataManager.getLeagueById(league)) {
            this.openSection(`league-${league.toLowerCase()}`);
        }
        if (team) {
            this.ui.showTeamModal(team, league || null);
            return;
        }
        if (upcoming) {
            const section = document.querySelector('.upcoming-games-section');
            if (section && !section.hidden) {
                section.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    }

    resolveSectionId(sectionId) {
        if (sectionId !== 'leagues') return sectionId || 'home';
        const league = this.dataManager.getLeagueById(this.currentLeague) || this.dataManager.getLeagues()[0];
        return league?.sectionId || 'home';
    }

    openSection(sectionId) {
        sectionId = this.resolveSectionId(sectionId);
        const navSection = sectionId.startsWith('league-') ? 'leagues' : sectionId;

        document.querySelectorAll('.nav-link').forEach(link => {
            link.classList.toggle('active', link.dataset.section === navSection);
        });

        this.updateLeagueIndicator(sectionId);
        this.showSection(sectionId);

        if (sectionId === 'news') {
            this.newsManager.loadAndDisplayNews('news-container', 'all');
        } else if (sectionId === 'top-stats') {
            if (window.topStatsManager) {
                const leagues = this.dataManager.getLeaguesReadyForTopStats();
                window.topStatsManager.syncLeagueFilters(leagues);
                window.topStatsManager.loadAndDisplayStats(window.topStatsManager.currentFilter);
            }
        } else if (sectionId === 'home') {
            this.renderHomePage();
        } else {
            const league = this.dataManager.getLeagueBySectionId(sectionId);
            if (league) {
                this.currentLeague = league.id;
                this.renderLeaguePage(league.id);
            }
        }

        this.updateLeagueSwitcher(sectionId);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    setupLeagueSwitcher() {
        if (this._leagueSwitcherReady) return;
        this._leagueSwitcherReady = true;

        document.getElementById('league-pages')?.addEventListener('click', (e) => {
            const btn = e.target.closest('.league-switch-btn');
            if (!btn) return;
            e.preventDefault();
            this.openSection(btn.dataset.section);
        });
    }

    setupStickyLeagueBar() {
        const header = document.querySelector('header');
        if (!header) return;

        const sync = () => {
            document.documentElement.style.setProperty('--site-header-height', `${header.offsetHeight}px`);
        };
        sync();
        if (window.ResizeObserver) {
            new ResizeObserver(sync).observe(header);
        } else {
            window.addEventListener('resize', sync);
        }
    }

    setupCompactHeader() {
        const header = document.querySelector('header');
        if (!header) return;

        const scrollRoom = () => {
            const doc = document.documentElement;
            return doc.scrollHeight - doc.clientHeight;
        };

        const onScroll = () => {
            const y = window.scrollY || document.documentElement.scrollTop || 0;
            const compact = header.classList.contains('is-compact');
            const delta = this._compactDelta || 74;
            // После сжатия страница становится короче. Если запаса прокрутки
            // почти нет, шапка сразу раскрывается обратно и начинает дёргаться.
            const canShrink = scrollRoom() - delta > 64;

            if (!compact && y > 40 && canShrink) {
                const before = header.offsetHeight;
                header.classList.add('is-compact');
                this._compactDelta = Math.max(1, before - header.offsetHeight);
            } else if (compact && y < 8) {
                header.classList.remove('is-compact');
            }
        };

        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
    }

    updateLeagueSwitcher(sectionId) {
        document.querySelectorAll('.league-switch-btn').forEach(btn => {
            const active = btn.dataset.section === sectionId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    // Настройка фильтра новостей
    setupNewsFilter() {
        document.querySelector('.news-filter')?.addEventListener('click', (e) => {
            const btn = e.target.closest('.news-filter-btn');
            if (!btn) return;
            e.preventDefault();

            const filter = btn.dataset.filter;
            document.querySelectorAll('.news-filter-btn').forEach(item => {
                item.classList.toggle('active', item === btn);
            });

            if (this.newsManager) {
                this.newsManager.loadAndDisplayNews('news-container', filter);
            }
        });
    }

    renderLeagueShell() {
        this.renderLeaguePages();
        this.renderNewsFilters();
        const active = document.querySelector('.nav-link.active');
        const sectionId = this.resolveSectionId(active?.dataset.section || 'home');
        this.showSection(sectionId);
        this.updateLeagueSwitcher(sectionId);
    }

    renderLeaguePages() {
        const host = document.getElementById('league-pages');
        if (!host) return;

        const switcher = `
            <div class="league-switcher" role="group" aria-label="Лиги">
                ${this.dataManager.getLeagues().map(item => `
                    <button type="button" class="league-switch-btn" data-section="${item.sectionId}" aria-pressed="false">${item.name}</button>
                `).join('')}
            </div>
        `;

        host.innerHTML = this.dataManager.getLeagues().map(league => {
            const note = this.dataManager.getLeagueFormatDescription(league.id);
            const popoverId = `${league.sectionId}-format`;
            return `
            <section id="${league.sectionId}" class="league-section hidden-section">
                <div class="league-header ${league.cssClass}">
                    <h2 class="visually-hidden">${league.name}</h2>
                    ${switcher}
                    <button type="button" class="league-info-btn" aria-label="Формат соревнований" aria-expanded="false" aria-controls="${popoverId}">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9"></circle>
                            <path d="M12 11v6"></path>
                            <circle cx="12" cy="8" r="0.8" fill="currentColor" stroke="none"></circle>
                        </svg>
                    </button>
                    <div id="${popoverId}" class="league-format-popover" hidden>
                        <p>${note}</p>
                    </div>
                </div>
                <h3 class="league-section-title">Положение команд</h3>
                <div class="teams-container" id="${league.sectionId}-teams"></div>
                <div class="league-content-divider"></div>
                <h3 class="league-section-title">Матчи</h3>
                <div class="matches-container" id="${league.sectionId}-matches"></div>
            </section>
        `;
        }).join('');
    }

    setupLeagueFormatPopovers() {
        if (this._leagueFormatPopoversReady) return;
        this._leagueFormatPopoversReady = true;

        document.addEventListener('click', (event) => {
            const btn = event.target.closest('.league-info-btn');
            if (btn) {
                event.stopPropagation();
                const header = btn.closest('.league-header');
                const popover = header?.querySelector('.league-format-popover');
                const willOpen = popover?.hidden;
                this.closeLeagueFormatPopovers();
                if (willOpen && popover) {
                    popover.hidden = false;
                    btn.setAttribute('aria-expanded', 'true');
                    const rect = btn.getBoundingClientRect();
                    popover.style.top = `${Math.round(rect.bottom + 8)}px`;
                    popover.style.right = `${Math.round(window.innerWidth - rect.right)}px`;
                    popover.style.left = 'auto';
                }
                return;
            }
            if (!event.target.closest('.league-format-popover')) {
                this.closeLeagueFormatPopovers();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') this.closeLeagueFormatPopovers();
        });
        window.addEventListener('scroll', () => this.closeLeagueFormatPopovers(), true);
    }

    closeLeagueFormatPopovers() {
        document.querySelectorAll('.league-format-popover').forEach(popover => {
            popover.hidden = true;
        });
        document.querySelectorAll('.league-info-btn').forEach(btn => {
            btn.setAttribute('aria-expanded', 'false');
        });
    }

    renderNewsFilters() {
        const el = document.querySelector('.news-filter');
        if (!el) return;

        const leagueButtons = this.dataManager.getLeagues().map(league =>
            `<button class="news-filter-btn" data-filter="${league.id}">${league.name}</button>`
        ).join('');

        el.innerHTML = `
            <button class="news-filter-btn active" data-filter="all">Все новости</button>
            ${leagueButtons}
            <button class="news-filter-btn" data-filter="general">Общие</button>
        `;
    }

    updateLeagueIndicator(sectionId, leagueId) {
        const indicator = document.getElementById('league-indicator');
        const header = document.querySelector('header');
        const leagueClasses = ['league-a', 'league-b', 'league-f', 'home'];

        header?.classList.remove(...leagueClasses);
        if (indicator) {
            indicator.className = 'current-league-indicator';
        }

        let league = null;
        if (sectionId === 'top-stats') {
            league = this.dataManager.getLeagueById(leagueId || window.topStatsManager?.currentFilter);
        } else if (sectionId && sectionId !== 'home' && sectionId !== 'news') {
            league = this.dataManager.getLeagueBySectionId(sectionId);
        }

        if (league) {
            header?.classList.add(league.cssClass);
            indicator?.classList.add(league.cssClass);
        }
    }

    showSection(sectionId) {
        document.querySelectorAll('section').forEach(section => {
            section.style.display = 'none';
            section.classList.add('hidden-section');
        });

        const targetSection = document.getElementById(sectionId);
        if (targetSection) {
            targetSection.classList.remove('hidden-section');
            targetSection.style.display = 'block';
        }
    }

    async renderHomePage() {
        if (!this.dataManager) {
            return;
        }

        this.updateSeasonChrome();
        this.updateHomeIntro();
        await this.renderLeagueOverview();
        await this.renderUpcomingGames();
        this.renderPastGameDays();
        this.updateStats();
        this.updateSeasonNav();
    }

    updateHomeIntro() {
        const el = document.getElementById('home-intro');
        if (!el) return;

        const archived = Boolean(this.dataManager.seasonMeta?.archived);
        const games = this.dataManager.getAllGamesForDisplay().filter(game =>
            game._fullDate && !isNaN(game._fullDate.getTime())
        );
        const total = games.length;
        const played = games.filter(game => game._hasResult).length;
        const remaining = Math.max(0, total - played);
        const regularProgress = this.dataManager.getLeagues().reduce((acc, league) => {
            const totals = this.dataManager.getRegularSeasonTotals(league.id);
            acc.played += totals.played;
            acc.expected += totals.total;
            return acc;
        }, { played: 0, expected: 0 });
        const nearRegularFinish = regularProgress.expected > 0
            && (regularProgress.played / regularProgress.expected) >= 0.8;

        const setIntro = (state, title, badge, text) => {
            el.dataset.state = state;
            el.innerHTML = `
                <div class="home-intro-row">
                    <h2>${title}</h2>
                    <span class="home-intro-badge">${badge}</span>
                </div>
                <p>${text}</p>
            `;
        };

        // Пустой остаток календаря ≠ конец сезона: следующие туры ещё не внесены.
        if (archived) {
            setIntro(
                'archived',
                'Сезон завершён',
                'Архив',
                'Все матчи сыграны. Таблицы, плей-офф остаются здесь — спасибо командам, судьям и болельщикам.'
            );
            return;
        }

        if (total === 0 || played === 0) {
            if (total === 0) {
                setIntro(
                    'upcoming',
                    'Сезон начинается',
                    'Скоро',
                    'Добро пожаловать на чемпионат Ульяновской области. Расписание и результаты появятся здесь.'
                );
                return;
            }

            setIntro(
                'start',
                'Старт сезона',
                'Анонс',
                `В календаре уже ${total} ${this.getPluralFormMatch(total)} — первый результат откроет таблицу. Следите за анонсами ближайшего тура.`
            );
            return;
        }

        if (remaining === 0) {
            setIntro(
                'live',
                'Сезон в разгаре',
                'Идёт',
                'Сыграны все объявленные матчи. Следующие игры появятся в расписании.'
            );
            return;
        }

        if (nearRegularFinish && remaining > 0) {
            setIntro(
                'stretch',
                'Финишная прямая',
                'Финиш',
                `Осталось ${remaining} ${this.getPluralFormMatch(remaining)}. Таблица и плей-офф решаются в ближайших матчах.`
            );
            return;
        }

        setIntro(
            'live',
            'Сезон в разгаре',
            'Идёт',
            `Сыграно ${played} ${this.getPluralFormMatch(played)} из ${total}. Результаты появляются по ходу туров — следите за таблицей и ближайшими играми.`
        );
    }

    updateSeasonNav() {
        const newsLink = document.querySelector('.nav-link[data-section="news"]');
        const topsLink = document.querySelector('.nav-link[data-section="top-stats"]');
        const hasNews = this.dataManager.hasNews();
        const topLeagues = this.dataManager.getLeaguesReadyForTopStats();

        if (newsLink) newsLink.hidden = !hasNews;
        if (topsLink) topsLink.hidden = topLeagues.length === 0;

        if (window.topStatsManager) {
            window.topStatsManager.syncLeagueFilters(topLeagues);
            if (!topLeagues.includes(window.topStatsManager.currentFilter)) {
                window.topStatsManager.currentFilter = topLeagues[0] || 'A';
            }
        }

        const active = document.querySelector('.nav-link.active');
        if (active?.hidden) {
            active.classList.remove('active');
            const homeLink = document.querySelector('.nav-link[data-section="home"]');
            homeLink?.classList.add('active');
            this.updateLeagueIndicator('home');
            this.showSection('home');
        }
    }

    async renderLeagueOverview() {
        const container = document.getElementById('league-overview');
        if (!container) return;

        const leagues = this.dataManager.getLeagues();

        let html = '';

        for (const league of leagues) {
            const teams = this.dataManager.getTeamsByLeague(league.id);
            const standings = this.dataManager.getLeagueStandings(league.id);
            const totalGames = this.dataManager.getTotalGamesPlayedByLeague(league.id);
            
            // Проверяем, завершен ли чемпионат (есть ли чемпион в плей-офф)
            const playoffBracket = this.dataManager.getPlayoffBracket(league.id);
            const champion = playoffBracket?.champion;
            const regularSeasonCompleted = this.dataManager.calculateRegularSeasonCompleted(league.id);
            
            html += `
                <div class="league-card">
                    <div class="league-card-header ${league.cssClass}">
                        <h3>${league.name}</h3>
                        <p>${teams.length} команд • ${totalGames} ${this.getPluralFormMatch(totalGames)}</p>
                    </div>
                    <div class="league-card-body">
            `;

            // Если есть чемпион - показываем пьедестал
            if (champion) {
                html += this.renderPodium(playoffBracket, standings, league.id);
            } else {
                // Иначе показываем топ-3 команды регулярки
                html += this.renderTopTeamsPreview(standings.slice(0, 3), league.id);
            }

            html += `
                    </div>
                    <div class="league-card-footer">
                        <a href="#league-${league.id.toLowerCase()}" class="league-link" data-league="${league.id}">Смотреть лигу</a>
                    </div>
                </div>
            `;
        }

        container.innerHTML = html;
        
        this.setupTeamPreviewClickHandlers();
        
        document.querySelectorAll('.league-link').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const league = this.dataManager.getLeagueById(link.dataset.league);
                if (!league) return;
                this.openSection(league.sectionId);
            });
        });
    }

    // Новый метод для рендера топ-3 команд регулярки
    renderTopTeamsPreview(topTeams, league) {
        return `
            <div class="league-teams-preview">
                ${topTeams.map((team, index) => `
                    <div class="league-team-preview" data-team-name="${team.teamName}" data-league="${league}">
                        <span class="team-position position-${index + 1}">${index + 1}</span>
                        <img src="${team.team.logo}" alt="${team.teamName}" 
                             onerror="this.onImageError(this)">
                        <span class="team-name">${team.teamName}</span>
                        <span class="team-record">${team.wins}-${team.losses}</span>
                    </div>
                `).join('')}
            </div>
        `;
    }

    // Новый метод для рендера пьедестала призеров
    renderPodium(playoffBracket, standings, league) {
        const champion = playoffBracket.champion;
        
        // Находим серебряного и бронзового призера
        const finalMatch = playoffBracket.final?.[0];
        const thirdPlaceMatch = playoffBracket.thirdPlace?.[0];
        
        // Серебряный призер - проигравший в финале
        let silverMedalist = null;
        if (finalMatch && finalMatch.winner) {
            silverMedalist = finalMatch.winner === finalMatch.team1 ? finalMatch.team2 : finalMatch.team1;
        }
        
        // Бронзовый призер - победитель матча за 3-е место
        let bronzeMedalist = null;
        if (thirdPlaceMatch && thirdPlaceMatch.winner) {
            bronzeMedalist = thirdPlaceMatch.winner;
        } else if (thirdPlaceMatch && thirdPlaceMatch.team1 && thirdPlaceMatch.team2 && !thirdPlaceMatch.winner) {
            // Если матч за 3-е место не сыгран, показываем участников
            bronzeMedalist = 'Матч за 3-е место';
        }

        // Получаем полные данные команд
        const championData = standings.find(t => t.teamName === champion);
        const silverData = standings.find(t => t.teamName === silverMedalist);
        const bronzeData = bronzeMedalist && !bronzeMedalist.includes('Матч') 
            ? standings.find(t => t.teamName === bronzeMedalist) 
            : null;

        return `
            <div class="podium-container">
                <div class="podium">
                    <!-- 2-е место (серебро) -->
                    <div class="podium-item silver">
                        <div class="podium-medal">
                            <span class="medal-icon">🥈</span>
                            <span class="medal-place">2-е место</span>
                        </div>
                        <div class="podium-team" data-team-name="${silverMedalist || ''}" data-league="${league}">
                            <img src="${silverData ? silverData.team.logo : ''}" 
                                 alt="${silverMedalist || 'Второе место'}" 
                                 onerror="this.onImageError(this)">
                            <span class="podium-team-name">${silverMedalist || 'Второе место'}</span>
                            ${silverData ? `<span class="podium-team-record">${silverData.wins}-${silverData.losses}</span>` : ''}
                        </div>
                    </div>
                    
                    <!-- 1-е место (золото) - центральное и самое высокое -->
                    <div class="podium-item gold">
                        <div class="podium-medal">
                            <span class="medal-icon">🥇</span>
                            <span class="medal-place">Чемпион</span>
                        </div>
                        <div class="podium-team" data-team-name="${champion || ''}" data-league="${league}">
                            <img src="${championData ? championData.team.logo : ''}" 
                                 alt="${champion || 'Чемпион'}" 
                                 onerror="this.onImageError(this)">
                            <span class="podium-team-name">${champion || 'Чемпион'}</span>
                            ${championData ? `<span class="podium-team-record">${championData.wins}-${championData.losses}</span>` : ''}
                        </div>
                    </div>
                    
                    <!-- 3-е место (бронза) -->
                    <div class="podium-item bronze">
                        <div class="podium-medal">
                            <span class="medal-icon">🥉</span>
                            <span class="medal-place">3-е место</span>
                        </div>
                        <div class="podium-team" data-team-name="${bronzeMedalist || ''}" data-league="${league}">
                            <img src="${bronzeData ? bronzeData.team.logo : ''}" 
                                 alt="${bronzeMedalist || 'Третье место'}" 
                                 onerror="this.onImageError(this)">
                            <span class="podium-team-name">${bronzeMedalist || 'Третье место'}</span>
                            ${bronzeData ? `<span class="podium-team-record">${bronzeData.wins}-${bronzeData.losses}</span>` : ''}
                        </div>
                    </div>
                </div>
                
                <!-- Если матч за 3-е место не сыгран, показываем дополнительную информацию -->
                ${bronzeMedalist === 'Матч за 3-е место' ? `
                    <div class="podium-third-place-info">
                        <div class="third-place-contenders">
                            <div class="contender" data-team-name="${thirdPlaceMatch.team1}" data-league="${league}">
                                <img src="${this.getTeamLogo(thirdPlaceMatch.team1, league)}" alt="${thirdPlaceMatch.team1}">
                                <span>${thirdPlaceMatch.team1}</span>
                            </div>
                            <span class="vs-small">VS</span>
                            <div class="contender" data-team-name="${thirdPlaceMatch.team2}" data-league="${league}">
                                <img src="${this.getTeamLogo(thirdPlaceMatch.team2, league)}" alt="${thirdPlaceMatch.team2}">
                                <span>${thirdPlaceMatch.team2}</span>
                            </div>
                        </div>
                        <p class="third-place-note">Матч за 3-е место ожидается</p>
                    </div>
                ` : ''}
            </div>
        `;
    }

    onImageError(img) {
        BasketballUtils.handleImageError({ target: img });
    }

    setupTeamPreviewClickHandlers() {
        document.querySelectorAll('.league-team-preview, .podium-team, .contender').forEach(preview => {
            preview.addEventListener('click', () => {
                const teamName = preview.dataset.teamName;
                const league = preview.dataset.league;
                
                if (teamName && !teamName.includes('Матч') && !teamName.includes('место')) {
                    // Показываем модальное окно команды
                    this.ui.showTeamModal(teamName, league);
                }
            });
        });
    }

    localDateKey(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    venueSortIndex(location) {
        const order = ['Манеж УлГПУ', 'ФОК Фаворит', 'Зал УлГУ'];
        const name = String(location || '').trim() || 'Зал не указан';
        const index = order.indexOf(name);
        return index === -1 ? order.length : index;
    }

    groupGamesByVenue(games) {
        const groups = new Map();
        games.forEach(game => {
            const name = String(game.location || '').trim() || 'Зал не указан';
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(game);
        });
        return [...groups.entries()]
            .sort((a, b) => {
                const byVenue = this.venueSortIndex(a[0]) - this.venueSortIndex(b[0]);
                if (byVenue !== 0) return byVenue;
                return a[0].localeCompare(b[0], 'ru');
            })
            .map(([name, list]) => ({
                name,
                games: list.slice().sort((a, b) => a._fullDate - b._fullDate)
            }));
    }

    formatClock(date) {
        return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }

    venueTimeLabel(games) {
        const times = games.map(game => this.formatClock(game._fullDate));
        if (times.length < 2 || times[0] === times[times.length - 1]) return times[0] || '';
        return `${times[0]}–${times[times.length - 1]}`;
    }

    isVenueSessionLive(games, now = new Date()) {
        const starts = games
            .map(game => game._fullDate)
            .filter(date => date && !isNaN(date.getTime()))
            .sort((a, b) => a - b);
        if (!starts.length) return false;
        const from = starts[0].getTime();
        const until = starts[starts.length - 1].getTime() + this.dataManager.getMatchDurationMs();
        const moment = now.getTime();
        return moment >= from && moment <= until && games.some(game => !this.dataManager.isGameScored(game));
    }

    renderVenueStream(games, live, replay = false) {
        const url = this.dataManager.getVenueStreamUrl(games[0]);
        if (!url) return '';
        const label = live ? 'Идёт трансляция' : (replay ? 'Смотреть запись' : 'Трансляция зала');
        return `
            <a class="gameday-stream${live ? ' is-live' : ''}" href="${this.escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <polygon points="5 3 19 12 5 21 5 3"/>
                </svg>
                ${label}
            </a>
        `;
    }

    escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    async renderUpcomingGames() {
        const container = document.getElementById('upcoming-games');
        if (!container) return;

        const allGames = this.dataManager.getAllGamesForDisplay();
        const upcomingGames = allGames
            .filter(game => this.dataManager.isGameOnSchedule(game))
            .sort((a, b) => a._fullDate - b._fullDate);
        const section = container.closest('.upcoming-games-section');

        const seasonArchived = Boolean(this.dataManager.seasonMeta?.archived);
        if (upcomingGames.length === 0 || seasonArchived) {
            if (section) section.hidden = true;
            container.innerHTML = '';
            return;
        }

        if (section) section.hidden = false;

        const gamesByDate = {};
        upcomingGames.forEach(game => {
            if (!game._fullDate || isNaN(game._fullDate.getTime())) return;
            const key = this.localDateKey(game._fullDate);
            if (!gamesByDate[key]) gamesByDate[key] = [];
            gamesByDate[key].push(game);
        });

        const now = new Date();
        container.innerHTML = Object.keys(gamesByDate).sort().slice(0, 5).map(key => {
            const dateGames = gamesByDate[key].sort((a, b) => a._fullDate - b._fullDate);
            const dateStr = this.matchesRenderer.formatGroupDate(dateGames[0]._fullDate);
            const venues = this.groupGamesByVenue(dateGames);
            return `
                <div class="gameday-day">
                    <h3 class="gameday-day-title">
                        ${dateStr}
                        <span class="gameday-day-detail">${dateGames.length} ${this.matchesRenderer.getPluralForm(dateGames.length)}</span>
                    </h3>
                    ${venues.map(venue => {
                        const live = this.isVenueSessionLive(venue.games, now);
                        const timeLabel = this.venueTimeLabel(venue.games);
                        return `
                            <section class="gameday-venue${live ? ' is-live' : ''}">
                                <div class="gameday-venue-head">
                                    <div class="gameday-venue-copy">
                                        <h4 class="gameday-venue-title">${this.escapeHtml(venue.name)}</h4>
                                        <p class="gameday-venue-meta">
                                            ${timeLabel}
                                            <span>${venue.games.length} ${this.matchesRenderer.getPluralForm(venue.games.length)}</span>
                                        </p>
                                    </div>
                                    ${this.renderVenueStream(venue.games, live)}
                                </div>
                                <div class="matches-grid">
                                    ${venue.games.map(game => this.matchesRenderer.renderMatchCard(game, game.league, 'schedule', {
                                        showLeague: true,
                                        timeOnly: true,
                                        hideLocation: true,
                                        hideStream: true
                                    })).join('')}
                                </div>
                            </section>
                        `;
                    }).join('')}
                </div>
            `;
        }).join('');

        this.setupUpcomingMatchClickHandlers();
    }

    renderPastGameDays() {
        const section = document.getElementById('past-gamedays');
        const container = document.getElementById('past-gamedays-list');
        if (!section || !container) return;

        const scored = this.dataManager.getAllGamesForDisplay()
            .filter(game => this.dataManager.isGameScored(game) && game._fullDate && !isNaN(game._fullDate.getTime()));
        const byVenue = new Map();
        scored.forEach(game => {
            const venue = String(game.location || '').trim() || 'Зал не указан';
            const day = this.localDateKey(game._fullDate);
            if (!byVenue.has(venue)) byVenue.set(venue, new Map());
            const days = byVenue.get(venue);
            if (!days.has(day)) days.set(day, []);
            days.get(day).push(game);
        });

        const venues = [...byVenue.entries()].sort((a, b) => {
            const byVenue = this.venueSortIndex(a[0]) - this.venueSortIndex(b[0]);
            if (byVenue !== 0) return byVenue;
            return a[0].localeCompare(b[0], 'ru');
        });

        if (!venues.length) {
            section.hidden = true;
            container.innerHTML = '';
            return;
        }

        section.hidden = false;
        container.innerHTML = venues.map(([venue, days]) => {
            const dayKeys = [...days.keys()].sort().reverse();
            return `
                <section class="venue-archive">
                    <h3 class="venue-archive-title">${this.escapeHtml(venue)}</h3>
                    ${dayKeys.map((key, index) => {
                        const games = days.get(key).slice().sort((a, b) => a._fullDate - b._fullDate);
                        const open = index === 0;
                        const dateStr = this.matchesRenderer.formatGroupDate(games[0]._fullDate);
                        return `
                            <div class="past-day">
                                <div class="past-day-head">
                                    <button type="button" class="past-day-toggle" aria-expanded="${open ? 'true' : 'false'}">
                                        <span>${dateStr}</span>
                                        <span class="gameday-venue-meta">${this.venueTimeLabel(games)} · ${games.length} ${this.matchesRenderer.getPluralForm(games.length)}</span>
                                    </button>
                                    ${this.renderVenueStream(games, false, true)}
                                </div>
                                <div class="past-day-body" ${open ? '' : 'hidden'}>
                                    <div class="matches-grid">
                                        ${games.map(game => this.matchesRenderer.renderMatchCard(game, game.league, 'results', {
                                            showLeague: true,
                                            timeOnly: true,
                                            hideLocation: true,
                                            hideStream: true
                                        })).join('')}
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </section>
            `;
        }).join('');

        container.querySelectorAll('.past-day-toggle').forEach(button => {
            button.addEventListener('click', () => {
                const day = button.closest('.past-day');
                const body = day.querySelector('.past-day-body');
                const willOpen = body.hidden;
                body.hidden = !willOpen;
                button.setAttribute('aria-expanded', String(willOpen));
            });
        });
        this.setupUpcomingMatchClickHandlers();
    }

    // Группировка матчей по датам
    groupGamesByDate(games) {
        const groups = {};
        
        games.forEach(game => {
            if (!game._fullDate) return;
            
            const dateKey = game._fullDate.toISOString().split('T')[0]; // YYYY-MM-DD
            
            if (!groups[dateKey]) {
                groups[dateKey] = [];
            }
            groups[dateKey].push(game);
        });
        
        return groups;
    }

    // Получение правильной формы слова
    getPluralFormMatch(count) {
        return BasketballUtils.getPluralForm(count, ['матч','матча','матчей']);
    }

    getPluralFormTeam(count) {
        return BasketballUtils.getPluralForm(count, ['команда','команды','команд']);
    }

    getPluralFormPlayed(count) {
        return BasketballUtils.getPluralForm(count, ['сыгран','сыграно','сыграно']);
    }

    setupGamePreviewClickHandlers() {
        document.querySelectorAll('.game-preview-card').forEach(card => {
            card.addEventListener('click', () => {
                const league = this.dataManager.getLeagueById(card.dataset.league);
                if (!league) return;
                this.openSection(league.sectionId);
                const matchesSection = document.getElementById(`${league.sectionId}-matches`);
                if (matchesSection) {
                    matchesSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            });
        });
    }

    renderLeaguePage(league) {
        // Рендерим положение команд
        this.renderLeagueStandings(league);
        
        // Рендерим матчи с использованием нового рендерера
        this.renderLeagueMatches(league);
    }

    winPct(stand) {
        return stand.played > 0 ? stand.wins / stand.played : 0;
    }

    sortStandingsByWinPct(standings) {
        const sorted = standings.slice().sort((a, b) => this.winPct(b) - this.winPct(a));
        const result = [];
        let i = 0;
        while (i < sorted.length) {
            const pct = this.winPct(sorted[i]);
            const group = [];
            while (i < sorted.length && this.winPct(sorted[i]) === pct) {
                group.push(sorted[i]);
                i++;
            }
            if (group.length > 1) {
                this.dataManager.sortTiedStandings(group);
            }
            result.push(...group);
        }
        return result;
    }

    hasUnevenPlayed(standings) {
        if (!standings || standings.length < 2) return false;
        const first = standings[0].played;
        return standings.some(stand => stand.played !== first);
    }

    allowWinPctSort(standings, groups) {
        if (groups?.length) {
            return groups.some(group => this.hasUnevenPlayed(group.standings));
        }
        return this.hasUnevenPlayed(standings);
    }

    annotateStandings(standings, playoffCount = 0) {
        const spots = Number(playoffCount) || 0;
        return standings.map((stand, index) => ({
            ...stand,
            place: index + 1,
            inPlayoffZone: spots > 0 && index < spots,
            isLastPlayoff: spots > 0 && index === spots - 1
        }));
    }

    renderStandingsRows(standings) {
        return standings.map(stand => {
            const isPlayoffTeam = Boolean(stand.inPlayoffZone);
            const isLastPlayoff = Boolean(stand.isLastPlayoff);
            const diff = stand.pointsFor - stand.pointsAgainst;

            return `<tr class="clickable-row${isPlayoffTeam ? ' playoff-spot' : ''}${isLastPlayoff ? ' playoff-spot-last' : ''}" data-team-name="${stand.teamName}">
                <td>${stand.place}</td>
                <td>
                    <div class="team-row">
                        <img src="${stand.team.logo}" alt="${stand.teamName}" class="team-logo-small" onerror="this.onImageError(this)">
                        ${stand.teamName}
                    </div>
                </td>
                <td>${stand.played}</td>
                <td>${stand.wins}/${stand.losses}</td>
                <td>${stand.played > 0 ? Math.round(stand.wins / stand.played * 1000) / 10 : 0}</td>
                <td>
                    ${this.renderTrendDots(stand.trand)}
                </td>
                <td>${stand.pointsFor}</td>
                <td>${stand.pointsAgainst}</td>
                <td class="${diff >= 0 ? 'positive' : 'negative'}">
                    ${diff >= 0 ? '+' : ''}${diff}
                </td>
                <td><strong>${stand.points}</strong></td>
            </tr>`;
        }).join('');
    }

    renderStandingsTable(standings, playoffCount = 0, groups = null) {
        const byWinPct = this.standingsSortBy === 'winpct' && this.allowWinPctSort(standings, groups);
        const orderedRows = (rows, spots) => {
            const sorted = byWinPct ? this.sortStandingsByWinPct(rows) : rows;
            return this.annotateStandings(sorted, spots);
        };
        const body = groups
            ? groups.map(group => `
                            <tbody>
                                <tr class="standings-group-label">
                                    <td colspan="10">${group.name}</td>
                                </tr>
                                ${this.renderStandingsRows(orderedRows(group.standings, group.playoffTeams))}
                            </tbody>
                        `).join('')
            : `<tbody>${this.renderStandingsRows(orderedRows(standings, playoffCount))}</tbody>`;

        const pctClass = byWinPct ? ' class="standings-col-active"' : '';
        const ptsClass = byWinPct ? '' : ' class="standings-col-active"';

        return `
                    <div class="table-container">
                        <table class="standings-table">
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Команда</th>
                                    <th>И</th>
                                    <th>В/П</th>
                                    <th${pctClass}>%</th>
                                    <th>Последние<br>5 игр</th>
                                    <th>Забито</th>
                                    <th>Пропущено</th>
                                    <th>+/-</th>
                                    <th${ptsClass}>О</th>
                                </tr>
                            </thead>
                            ${body}
                        </table>
                    </div>`;
    }

    async renderLeagueStandings(league) {
        const container = document.getElementById(`league-${league.toLowerCase()}-teams`);
        if (!container) return;

        const standings = this.dataManager.getLeagueStandings(league);
        const splitGroups = this.dataManager.getSplitGroupTables(league);
        
        if (standings.length === 0) {
            container.innerHTML = '<p class="no-teams">Команды не найдены</p>';
            return;
        }

        const regularSeasonCompleted = this.dataManager.calculateRegularSeasonCompleted(league);
        const playoffBracket = this.dataManager.getPlayoffBracket(league);
        const hasPlayoffGames = this.dataManager.games.some(game => 
            game.gameType === 'playoff' && game.league === league
        );
        const shouldShowPlayoffTab = regularSeasonCompleted || hasPlayoffGames;

        const regularTables = splitGroups
            ? this.renderStandingsTable(standings, 0, splitGroups)
            : this.renderStandingsTable(standings, this.dataManager.getPlayoffTeamsCount(league));
        const showWinPctSort = this.allowWinPctSort(standings, splitGroups);

        let html = `
            <div class="standings-container">
                <div class="playoff-tabs">
                    <button class="playoff-tab active" data-tab="regular">
                        <span class="playoff-tab-icon">📊</span>
                        Регулярный сезон
                    </button>
                    ${shouldShowPlayoffTab ? `
                        <button class="playoff-tab" data-tab="playoff">
                            <span class="playoff-tab-icon">🏆</span>
                            Плей-офф
                        </button>
                    ` : ''}
                </div>
                
                <div class="playoff-tab-content active" id="regular-tab">
                    <div class="standings-toolbar">
                        ${showWinPctSort ? `
                        <div class="standings-sort" role="group" aria-label="Сортировка таблицы">
                            <button type="button" class="standings-sort-btn${this.standingsSortBy === 'points' ? ' active' : ''}" data-standings-sort="points">По очкам</button>
                            <button type="button" class="standings-sort-btn${this.standingsSortBy === 'winpct' ? ' active' : ''}" data-standings-sort="winpct">По % побед</button>
                        </div>
                        ` : ''}
                        <button type="button" class="standings-hint-btn" aria-label="Как считается таблица" aria-expanded="false" aria-controls="standings-hint-${league}">?</button>
                        <div id="standings-hint-${league}" class="standings-hint-popover" hidden>
                            <p>${showWinPctSort
                                ? 'По очкам — официальные места. При равенстве очков (и при равном проценте побед) смотрятся личные встречи внутри этой группы: неигравшие имеют +/- 0. Если личных встреч не было — общий +/-. По проценту побед таблица пересчитывается целиком, включая номера мест и зону плей-офф.'
                                : 'Таблица считается по очкам. При равенстве — личные встречи (у неигравших +/- 0), если встреч не было — общий +/-.'}</p>
                        </div>
                    </div>
                    ${regularTables}
                </div>
                
                <div class="playoff-tab-content" id="playoff-tab">
        `;

        if (shouldShowPlayoffTab) {
            html += this.renderPlayoffBracket(playoffBracket, league, standings);
        } else {
            html += `
                <div class="playoff-not-available">
                    <div class="playoff-locked">
                        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                        </svg>
                        <h3>Плей-офф еще не начался</h3>
                        <p>Сетка плей-офф будет доступна после завершения регулярного сезона</p>
                    </div>
                </div>
            `;
        }

        html += `
                </div>
            </div>
        `;

        container.innerHTML = html;

        // Настраиваем вкладки
        this.setupPlayoffTabs(container);
        this.setupStandingsToolbar(container, league);
        
        // Добавляем обработчики для кликов по командам в регулярке
        container.querySelectorAll('.clickable-row').forEach(element => {
            element.addEventListener('click', (e) => {
                const teamName = e.currentTarget.dataset.teamName;
                this.ui.showTeamModal(teamName, league);
            });
        });
        
        // Добавляем обработчики для кликов по матчам плей-офф
        setTimeout(() => {
            this.setupPlayoffMatchClickHandlers(league);
        }, 100);
    }

    getSeedBadgeClass(seed) {
        if (!seed) return '';
        if (seed === 1) return 'playoff-seed-1';
        if (seed === 2) return 'playoff-seed-2';
        if (seed === 3) return 'playoff-seed-3';
        if (seed <= 6) return 'playoff-seed-4';
        return '';
    }

    renderPlayoffBracket(bracket, league, standings) {
        const quarterfinals = bracket.quarterfinals || [];
        const semifinals = bracket.semifinals || [];
        const thirdPlace = bracket.thirdPlace || [];
        const final = bracket.final || [];
        const champion = bracket.champion;
        const format = quarterfinals.length > 0 ? '6' : '4';

        const getTeamSeed = (teamName) => {
            if (!teamName) return null;
            const teamIndex = standings.findIndex(t =>
                this.dataManager.normalizeTeamName(t.teamName) === this.dataManager.normalizeTeamName(teamName)
            );
            return teamIndex >= 0 ? teamIndex + 1 : null;
        };

        const isPlaceholder = (name) => {
            if (!name) return true;
            return /^(TBD|Win |Lose |Победитель|Проигравший)/i.test(name);
        };

        const scoresForPlace = (place, game) => {
            if (!game || game.scoreHome == null || game.scoreAway == null) {
                return [null, null];
            }
            const home = this.dataManager.normalizeTeamName(game.teamHome);
            const team1 = this.dataManager.normalizeTeamName(place.team1);
            if (home === team1) {
                return [game.scoreHome, game.scoreAway];
            }
            return [game.scoreAway, game.scoreHome];
        };

        const renderLine = (teamName, seed, score, isWinner, isLoser) => {
            const waiting = isPlaceholder(teamName);
            const display = teamName || 'Ожидается';
            const logo = waiting ? '' : this.getTeamLogo(teamName, league);
            return `
                <div class="bracket-line ${isWinner ? 'is-winner' : ''} ${isLoser ? 'is-loser' : ''} ${waiting ? 'is-wait' : ''}">
                    ${seed ? `<span class="bracket-seed ${this.getSeedBadgeClass(seed)}" title="Место в регулярке: ${seed}">${seed}</span>` : '<span class="bracket-seed bracket-seed--empty"></span>'}
                    ${logo
                        ? `<img src="${logo}" alt="" class="bracket-logo" onerror="this.onImageError(this)">`
                        : '<span class="bracket-logo bracket-logo--empty"></span>'}
                    <span class="bracket-name">${display}</span>
                    <span class="bracket-score">${score == null ? '' : score}</span>
                </div>
            `;
        };

        const renderGame = (place, game, label) => {
            const done = place.winner != null;
            const [score1, score2] = scoresForPlace(place, game);
            const gameId = game?.id || '';
            return `
                <div class="bracket-game playoff-match ${done ? 'is-done' : 'is-pending'}"
                     data-game-id="${gameId}"
                     data-league="${league}">
                    <div class="bracket-game-label">${label}</div>
                    ${renderLine(place.team1, place.team1Seed, score1, done && place.winner === place.team1, done && place.winner && place.winner !== place.team1)}
                    ${renderLine(place.team2, place.team2Seed, score2, done && place.winner === place.team2, done && place.winner && place.winner !== place.team2)}
                </div>
            `;
        };

        const qfHtml = quarterfinals.map((qf, index) => {
            const game = qf.games?.[0] || null;
            return renderGame(qf, game, `1/4 · ${index + 1}`);
        }).join('');

        const sfHtml = semifinals.map((sf, index) => {
            const game = sf.games?.[0] || null;
            const place = {
                ...sf,
                team2: sf.team2 || (quarterfinals.length ? `Победитель 1/4 ${index + 1}` : 'TBD')
            };
            return renderGame(place, game, `1/2 · ${index + 1}`);
        }).join('');

        let finalHtml = '';
        if (final[0]) {
            const match = final[0];
            const game = match.games?.[0] || null;
            const place = {
                ...match,
                team1: match.team1 || 'Победитель 1/2 1',
                team2: match.team2 || 'Победитель 1/2 2'
            };
            finalHtml = renderGame(place, game, 'Финал');
        }

        let thirdHtml = '';
        if (thirdPlace[0]) {
            const match = thirdPlace[0];
            const game = match.games?.[0] || null;
            const place = {
                ...match,
                team1: match.team1 || 'Проигравший 1/2 1',
                team2: match.team2 || 'Проигравший 1/2 2'
            };
            thirdHtml = renderGame(place, game, 'За 3-е место');
        }

        let championHtml = '';
        if (champion) {
            const championSeed = getTeamSeed(champion);
            championHtml = `
                <div class="champion-team">
                    <span class="trophy">Чемпион</span>
                    <strong class="champion-name">${champion}</strong>
                    ${championSeed ? `<span class="champion-seed-info">${championSeed} место в регулярке</span>` : ''}
                </div>
            `;
        }

        const qfColumn = quarterfinals.length ? `
            <div class="bracket-round" data-round="qf">
                <div class="bracket-round-label">1/4 финала</div>
                <div class="bracket-round-games">${qfHtml}</div>
            </div>
            <div class="bracket-join" aria-hidden="true"></div>
        ` : '';

        return `
            <div class="bracket-wrap">
                <div class="bracket bracket--${format}">
                    ${qfColumn}
                    <div class="bracket-round" data-round="sf">
                        <div class="bracket-round-label">1/2 финала</div>
                        <div class="bracket-round-games">${sfHtml}</div>
                    </div>
                    <div class="bracket-join" aria-hidden="true"></div>
                    <div class="bracket-round" data-round="final">
                        <div class="bracket-round-label">Финал</div>
                        <div class="bracket-round-games">
                            ${finalHtml}
                            ${championHtml}
                            ${thirdHtml}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    setupStandingsToolbar(container, league) {
        const toolbar = container.querySelector('.standings-toolbar');
        if (!toolbar) return;

        toolbar.querySelectorAll('[data-standings-sort]').forEach(btn => {
            btn.addEventListener('click', () => {
                const next = btn.dataset.standingsSort;
                if (next === this.standingsSortBy) return;
                this.standingsSortBy = next;
                this.renderLeagueStandings(league);
            });
        });

        const hintBtn = toolbar.querySelector('.standings-hint-btn');
        const hint = toolbar.querySelector('.standings-hint-popover');
        if (!hintBtn || !hint) return;

        hintBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            const willOpen = hint.hidden;
            hint.hidden = !willOpen;
            hintBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            if (willOpen) {
                window.setTimeout(() => {
                    document.addEventListener('click', () => {
                        hint.hidden = true;
                        hintBtn.setAttribute('aria-expanded', 'false');
                    }, { once: true });
                }, 0);
            }
        });
    }

    // Новый метод для настройки вкладок плей-офф
    setupPlayoffTabs(container) {
        const tabs = container.querySelector('.playoff-tabs');
        
        tabs?.querySelectorAll('.playoff-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                e.preventDefault();
                const tabName = e.currentTarget.dataset.tab;
                
                // Убираем активный класс у всех вкладок
                tabs.querySelectorAll('.playoff-tab').forEach(t => {
                    t.classList.remove('active');
                });
                
                // Добавляем активный класс текущей вкладке
                e.currentTarget.classList.add('active');
                
                // Убираем активный класс у всех контентов
                container.querySelectorAll('.playoff-tab-content').forEach(content => {
                    content.classList.remove('active');
                });
                
                // Показываем нужный контент
                container.querySelector(`#${tabName}-tab`).classList.add('active');
            });
        });
    }

    renderTrendDots(trand) {
        // Берем последние 5 игр или меньше, если игр было меньше
        const lastGames = trand.slice(-5);
        let html = '';
        
        for (let i = 0; i < 5; i++) {
            if (i < lastGames.length) {
                const result = lastGames[i];
                html += `<div class="dot ${result === '1' ? 'green' : 'red'}"></div>`;
            } else {
                html += '<div class="dot" style="background-color: #ccc;"></div>';
            }
        }
        
        return html;
    }

    renderLeagueMatches(league) {
        const containerId = `league-${league.toLowerCase()}-matches`;
        this.matchesRenderer.renderLeagueMatches(league, containerId);
    }

    getTeamLogo(teamName, league) {
        const team = this.dataManager.getTeamByName(teamName, league);
        return BasketballUtils.resolveTeamLogo(team?.logo);
    }

    updateStats() {
        if (!this.dataManager) return;
        
        const totalTeams = this.dataManager.teams.length;
        const totalGames = this.dataManager.games.length;
        
        // Подсчет игроков: 12 игроков * количество команд
        const estimatedPlayers = totalTeams * 12;
        
        const leaguesCount = this.dataManager.getLeagues().length;
        document.getElementById('active-leagues').textContent = leaguesCount;
        document.getElementById('total-teams').textContent = totalTeams;
        document.getElementById('total-teams-label').textContent = this.getPluralFormTeam(totalTeams);;
        document.getElementById('total-games').textContent = totalGames;
        document.getElementById('total-games-label').textContent = this.getPluralFormMatch(totalGames);
        document.getElementById('total-players').textContent = `${estimatedPlayers}+`;
    }

    // Также обновляем setupUpcomingMatchClickHandlers для главной страницы
    setupUpcomingMatchClickHandlers() {
        document.querySelectorAll('#upcoming-games .match-card, #past-gamedays .match-card').forEach(card => {
            if (card.dataset.bound === '1') return;
            card.dataset.bound = '1';
            card.addEventListener('click', (e) => {
                if (e.target.closest('a')) return;
                const gameId = card.dataset.gameId;
                const league = card.dataset.league;
                const game = this.dataManager.getGameById(gameId);
                
                if (game) {
                    this.showMatchDetailsModal(game, league);
                }
            });
        });
    }

    // Добавляем метод для показа модального окна с деталями матча
    showMatchDetailsModal(game, league) {
        // Используем тот же метод, что и в MatchesRenderer
        this.matchesRenderer.showMatchDetailsModal(game, league);
    }

    // Добавьте этот метод в класс HomePage после метода setupUpcomingMatchClickHandlers

    setupPlayoffMatchClickHandlers(league) {
        document.querySelectorAll('.playoff-match').forEach(card => {
            card.addEventListener('click', async (e) => {
                             
                const gameId = card.dataset.gameId;
                if (!gameId) return;
                const game = this.dataManager.getGameById(gameId);

                if (game) {
                    // Проверяем наличие картинки результата
                    const resultImageUrl = this.dataManager.getGameResultImage(game.id);
                    const hasResultImage = await this.dataManager.checkImageExists(resultImageUrl);
                
                    if (hasResultImage) {
                        window.homePage.matchesRenderer.showFullscreenImage(resultImageUrl, `${game.teamHome} vs ${game.teamAway}`);
                    } else {
                        this.showMatchDetailsModal(game, league);
                    }
                }           
            });
        });
    }
}

// Инициализация при загрузке страницы
// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', function() {
    
    const dataManager = new BasketballData();
    
    dataManager.ready.then(() => {
        // Создаем базовый UI
        const ui = new BasketballUI(dataManager);
        
        // Создаем главную страницу
        const homePage = new HomePage(dataManager, ui);
        
        // Создаем менеджер топ статистики
        const topStatsManager = new TopStatsManager(dataManager);
        
        // Сохраняем в глобальной области
        window.basketballUI = ui;
        window.basketballData = dataManager;
        window.homePage = homePage;
        window.topStatsManager = topStatsManager;
        
        console.log('Приложение инициализировано');
    }).catch(error => {
        console.error('Ошибка инициализации:', error);
        // Даже при ошибке скрываем loading
        document.getElementById('fullscreen-loading').style.display = 'none';
    });
});