// Reunite Lost & Found System - Core Application Logic (v3.0)
const app = {
    // State Variables
    items: [],
    notifications: [],
    claims: [],
    emails: [],
    activeTab: 'dashboard',
    selectedImageCategory: 'default',
    currentDetailItem: null,
    currentUser: null,
    
    // API prefix helper for local file:// access
    api(path) {
        const base = window.location.protocol === 'file:' ? 'http://localhost:3000' : '';
        return base + path;
    },
    
    // Networking State
    socket: null,
    wsReconnectTimer: null,
    
    // Interactive Map Nodes
    selectedLocation: null,
    mapLocations: [
        { name: 'University Library 2nd Floor', x: 80, y: 45, radius: 18, color: '#d97706' },
        { name: 'Library Cafe Area', x: 130, y: 65, radius: 15, color: '#3b82f6' },
        { name: 'Metro Park Dog Play Zone', x: 260, y: 105, radius: 22, color: '#10b981' },
        { name: 'Science Building Cafeteria', x: 350, y: 40, radius: 20, color: '#ef4444' },
        { name: 'Main Gym Entrance bench', x: 200, y: 75, radius: 16, color: '#8b5cf6' },
        { name: 'Student Lounge Complex', x: 370, y: 110, radius: 18, color: '#ec4899' }
    ],

    // Vocabulary for tag suggestions
    tagVocabulary: {
        electronics: ['iphone', 'apple', 'samsung', 'phone', 'charger', 'macbook', 'headphones', 'screen protector', 'usb'],
        wallets: ['wallet', 'leather', 'brown', 'black', 'fossil', 'id card', 'cash', 'cardholder'],
        keys: ['keys', 'keyring', 'keychain', 'brass', 'copper', 'lego', 'lanyard'],
        documents: ['id card', 'passport', 'driver license', 'student id', 'paper', 'wallet'],
        clothing: ['shirt', 'jacket', 'watch', 'rolex', 'ring', 'glasses', 'hat', 'cap', 'gold'],
        pets: ['dog', 'cat', 'puppy', 'retriever', 'sunny', 'collar', 'red collar', 'collar tag'],
        others: ['backpack', 'umbrella', 'book', 'bottle', 'headphones', 'earrings']
    },

    // Sample Images Map
    categoryImages: {
        default: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=300&auto=format&fit=crop&q=60',
        electronics: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=300&auto=format&fit=crop&q=60',
        wallets: 'https://images.unsplash.com/photo-1627124718515-e219b67f8f2e?w=300&auto=format&fit=crop&q=60',
        keys: 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=300&auto=format&fit=crop&q=60',
        documents: 'https://images.unsplash.com/photo-1450133064473-71024230f91b?w=300&auto=format&fit=crop&q=60',
        clothing: 'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?w=300&auto=format&fit=crop&q=60',
        pets: 'https://images.unsplash.com/photo-1543466835-00a7907e9de1?w=300&auto=format&fit=crop&q=60',
        others: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?w=300&auto=format&fit=crop&q=60'
    },

    // Initialization
    init() {
        console.log("Initializing Reunite v3.0 Premium Portal...");
        
        // Load logged-in user from localStorage
        const storedUser = localStorage.getItem('reunite_user');
        if (storedUser) {
            this.currentUser = JSON.parse(storedUser);
            this.updateUserUI();
        }
        
        // Setup WebSockets
        this.connectWebSocket();
        
        // Register Event Listeners
        this.registerEventListeners();
        
        // Fetch Initial State via HTTP as a fallback
        this.fetchData();
        
        // Render initial UI state
        this.renderAll();
    },

    // Connect to Spring Boot backend WebSockets server
    connectWebSocket() {
        const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socketUrl = `${wsProtocol}//${window.location.host || 'localhost:3000'}/ws-reunite`;
        
        console.log(`Connecting to WebSocket server at: ${socketUrl}`);
        this.socket = new WebSocket(socketUrl);

        this.socket.onopen = () => {
            console.log("WebSocket connection established successfully.");
            this.updateNetworkBadge(true);
            if (this.wsReconnectTimer) clearInterval(this.wsReconnectTimer);
        };

        this.socket.onmessage = (e) => {
            try {
                const data = JSON.parse(e.data);
                this.handleSocketMessage(data);
            } catch (err) {
                console.error("Error reading WebSocket broadcast payload", err);
            }
        };

        this.socket.onclose = () => {
            console.warn("WebSocket closed. Reconnecting in 3s...");
            this.updateNetworkBadge(false);
            if (this.wsReconnectTimer) clearTimeout(this.wsReconnectTimer);
            this.wsReconnectTimer = setTimeout(() => {
                this.connectWebSocket();
            }, 3000);
        };

        this.socket.onerror = (err) => {
            console.error("WebSocket socket error:", err);
            this.socket.close();
        };
    },

    // Update connectivity label indicator
    updateNetworkBadge(isConnected) {
        const badge = document.getElementById('reunite-network-badge');
        if (!badge) return;
        const dot = badge.querySelector('.badge-dot');
        const txt = badge.querySelector('.badge-text');
        
        if (isConnected) {
            dot.style.background = '#00f0ff'; // Cyan
            txt.textContent = 'Live Sync';
            txt.style.color = '#00f0ff';
        } else {
            dot.style.background = '#94a3b8'; // Grey
            txt.textContent = 'Offline';
            txt.style.color = '#94a3b8';
        }
    },

    // Handle WebSocket messages
    handleSocketMessage(data) {
        console.log(`Socket payload received: ${data.type}`);
        
        switch (data.type) {
            case 'init_state':
            case 'state_updated':
                this.items = data.items;
                this.notifications = data.notifications;
                this.claims = data.claims || [];
                this.emails = data.emails || [];
                this.renderAll();
                break;
                
            case 'match_found':
                const match = data.match;
                const isReporter = this.currentUser && 
                    (match.lostItem.reporterUser === this.currentUser.username || 
                     match.foundItem.reporterUser === this.currentUser.username);
                
                if (isReporter) {
                    this.showToast('Reunite Matchmaker', `Smart Match found (${match.confidence}% confidence). Check your mock emails!`, 'success');
                } else {
                    this.showToast('Smart Engine', `Smart Matchmaker scanned a new potential reunion!`, 'info');
                }
                
                this.notifications.unshift(data.notification);
                this.fetchData(); // Trigger full HTTP reload to get latest claims and emails
                break;

            default:
                break;
        }
    },

    // Fallback load datasets via REST
    async fetchData() {
        try {
            const resItems = await fetch(this.api('/api/items'));
            this.items = await resItems.json();
            
            const resNotis = await fetch(this.api('/api/notifications'));
            this.notifications = await resNotis.json();

            const resClaims = await fetch(this.api('/api/claims'));
            this.claims = await resClaims.json();

            const resEmails = await fetch(this.api('/api/emails'));
            this.emails = await resEmails.json();
            
            this.renderAll();
        } catch (e) {
            console.error("HTTP error pulling database logs.", e);
        }
    },

    // Register UI listeners
    registerEventListeners() {
        // Tab clicks
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.switchTab(btn.dataset.tab);
            });
        });

        // Logo click resets to Dashboard
        document.getElementById('nav-logo-btn').addEventListener('click', (e) => {
            e.preventDefault();
            this.switchTab('dashboard');
        });

        // Notifications dropdown toggle
        const notiBtn = document.getElementById('btn-notifications-toggle');
        const notiPanel = document.getElementById('dropdown-notifications');
        notiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.closeAllDropdownsExcept('notifications');
            const isOpen = notiPanel.classList.contains('active');
            if (isOpen) {
                notiPanel.classList.remove('active');
                notiBtn.setAttribute('aria-expanded', 'false');
                notiPanel.setAttribute('aria-hidden', 'true');
            } else {
                notiPanel.classList.add('active');
                notiBtn.setAttribute('aria-expanded', 'true');
                notiPanel.setAttribute('aria-hidden', 'false');
                this.triggerNotificationsBadge(false);
            }
        });

        // Email dropdown toggle
        const emailBtn = document.getElementById('btn-emails-toggle');
        const emailPanel = document.getElementById('dropdown-emails');
        emailBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.closeAllDropdownsExcept('emails');
            const isOpen = emailPanel.classList.contains('active');
            if (isOpen) {
                emailPanel.classList.remove('active');
                emailBtn.setAttribute('aria-expanded', 'false');
                emailPanel.setAttribute('aria-hidden', 'true');
            } else {
                emailPanel.classList.add('active');
                emailBtn.setAttribute('aria-expanded', 'true');
                emailPanel.setAttribute('aria-hidden', 'false');
                this.triggerEmailsBadge(false);
            }
        });

        // Close dropdowns on external click
        document.addEventListener('click', () => {
            this.closeAllDropdownsExcept(null);
        });

        if (notiPanel) {
            notiPanel.addEventListener('click', (e) => e.stopPropagation());
        }
        if (emailPanel) {
            emailPanel.addEventListener('click', (e) => e.stopPropagation());
        }

        // Mark all read in notification panel
        document.getElementById('btn-clear-notifications').addEventListener('click', async () => {
            try {
                await fetch(this.api('/api/notifications/read-all'), { method: 'POST' });
                this.notifications.forEach(n => n.read = true);
                this.renderNotificationsList();
                this.showToast('System', 'All notifications marked as read', 'success');
            } catch (e) {
                console.error("Failed marking notifications read", e);
            }
        });

        // Report item form overlay triggers
        const reportBtn = document.getElementById('btn-report-now');
        const reportClose = document.getElementById('modal-report-close');
        const reportCancel = document.getElementById('btn-report-cancel');

        reportBtn.addEventListener('click', () => {
            this.openReportModal('Lost');
        });
        reportClose.addEventListener('click', () => this.closeModal('modal-report-item'));
        reportCancel.addEventListener('click', () => this.closeModal('modal-report-item'));

        // Form submit
        const formReport = document.getElementById('form-report-item');
        formReport.addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleReportSubmission();
        });

        // Category/Image Selector in Report Form
        const imageOptions = document.querySelectorAll('#report-image-picker .image-option');
        imageOptions.forEach(opt => {
            opt.addEventListener('click', () => {
                imageOptions.forEach(o => o.classList.remove('selected'));
                opt.classList.add('selected');
                this.selectedImageCategory = opt.dataset.imageCategory;
            });
        });

        // Sync report modal status inputs to labels
        document.getElementById('report-status-lost').addEventListener('change', () => this.toggleFormLabels('Lost'));
        document.getElementById('report-status-found').addEventListener('change', () => this.toggleFormLabels('Found'));

        // Details Modal closer
        document.getElementById('modal-detail-close').addEventListener('click', () => this.closeModal('modal-item-detail'));

        // Claim Verification Modal triggers
        document.getElementById('modal-claim-close').addEventListener('click', () => this.closeModal('modal-claim-item'));
        document.getElementById('btn-claim-cancel').addEventListener('click', () => this.closeModal('modal-claim-item'));
        document.getElementById('btn-claim-submit').addEventListener('click', () => this.handleClaimSubmission());

        // Search & Filters inputs in listings tab
        document.getElementById('search-listings-input').addEventListener('input', () => this.renderListingsTab());
        document.getElementById('sort-listings').addEventListener('change', () => this.renderListingsTab());
        document.getElementById('filter-category').addEventListener('change', () => this.renderListingsTab());
        document.getElementById('filter-location').addEventListener('input', () => this.renderListingsTab());

        document.querySelectorAll('input[name="filter-status"]').forEach(radio => {
            radio.addEventListener('change', () => this.renderListingsTab());
        });

        // Reset Filters Button
        document.getElementById('btn-reset-filters').addEventListener('click', () => {
            document.getElementById('filter-category').value = 'all';
            document.getElementById('status-radio-all').checked = true;
            document.getElementById('filter-location').value = '';
            document.getElementById('search-listings-input').value = '';
            document.getElementById('sort-listings').value = 'newest';
            this.renderListingsTab();
            this.showToast('Filters Reset', 'All filters restored to default.', 'info');
        });

        // Map Canvas Listeners
        const reportMapCanvas = document.getElementById('report-map-canvas');
        if (reportMapCanvas) {
            reportMapCanvas.addEventListener('click', (e) => this.handleReportMapClick(e));
        }

        // Auto-tag Recommendations Input Listeners
        const inputName = document.getElementById('input-item-name');
        const inputDesc = document.getElementById('input-description');
        const inputCategory = document.getElementById('input-category');

        if (inputName) inputName.addEventListener('input', () => this.updateTagRecommendations());
        if (inputDesc) inputDesc.addEventListener('input', () => this.updateTagRecommendations());
        if (inputCategory) inputCategory.addEventListener('change', () => this.updateTagRecommendations());
    },

    closeAllDropdownsExcept(activeDropdown) {
        const notiBtn = document.getElementById('btn-notifications-toggle');
        const notiPanel = document.getElementById('dropdown-notifications');
        const emailBtn = document.getElementById('btn-emails-toggle');
        const emailPanel = document.getElementById('dropdown-emails');

        if (activeDropdown !== 'notifications') {
            notiPanel.classList.remove('active');
            notiBtn.setAttribute('aria-expanded', 'false');
            notiPanel.setAttribute('aria-hidden', 'true');
        }
        if (activeDropdown !== 'emails') {
            emailPanel.classList.remove('active');
            emailBtn.setAttribute('aria-expanded', 'false');
            emailPanel.setAttribute('aria-hidden', 'true');
        }
    },

    // Navigation Tab Switcher
    switchTab(tabId) {
        this.activeTab = tabId;
        
        // Update nav active classes
        document.querySelectorAll('.nav-btn').forEach(btn => {
            if (btn.dataset.tab === tabId) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        // Toggle page view sections
        document.querySelectorAll('.app-view').forEach(view => {
            if (view.id === `view-${tabId}`) {
                view.classList.add('active');
            } else {
                view.classList.remove('active');
            }
        });

        // Scroll to top
        window.scrollTo({ top: 0, behavior: 'smooth' });

        // Specific tab actions
        if (tabId === 'admin') {
            this.renderAdminTab();
        }
    },

    // UI Updates
    renderAll() {
        this.renderDashboardStats();
        this.renderRecentActivity();
        this.renderMatchesFeed();
        this.renderListingsTab();
        this.renderNotificationsList();
        this.renderAnalyticsCharts();
        this.renderEmailsPanel();
        this.renderAdminTab();
    },

    renderDashboardStats() {
        const lostCount = this.items.filter(item => item.status === 'Lost').length;
        const foundCount = this.items.filter(item => item.status === 'Found').length;
        const claimedCount = this.items.filter(item => item.status === 'Claimed').length;
        
        const total = lostCount + foundCount + claimedCount;
        const successRate = total > 0 ? Math.round((claimedCount / (claimedCount + lostCount)) * 100) : 0;

        document.getElementById('stat-count-lost').textContent = lostCount;
        document.getElementById('stat-count-found').textContent = foundCount;
        document.getElementById('stat-count-claimed').textContent = claimedCount;
        document.getElementById('stat-count-ratio').textContent = `${successRate}%`;
    },

    renderRecentActivity() {
        const recentContainer = document.getElementById('recent-activity-container');
        recentContainer.innerHTML = '';

        // Sort items by creation time descending, take top 4
        const sortedItems = [...this.items].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 4);

        if (sortedItems.length === 0) {
            recentContainer.innerHTML = '<div style="color: var(--text-muted); text-align: center; padding: 2rem;">No items reported yet.</div>';
            return;
        }

        sortedItems.forEach(item => {
            const itemEl = document.createElement('div');
            itemEl.className = 'activity-item';
            itemEl.setAttribute('role', 'button');
            itemEl.setAttribute('aria-label', `View details for ${item.name}`);
            itemEl.addEventListener('click', () => this.openDetailModal(item));

            const badgeClass = item.status === 'Lost' ? 'badge-lost' : (item.status === 'Found' ? 'badge-found' : 'badge-claimed');
            const dateStr = new Date(item.date).toLocaleDateString([], { month: 'short', day: 'numeric' });

            itemEl.innerHTML = `
                <div class="item-meta">
                    <div class="item-thumb"><i class="${this.getCategoryIcon(item.category)}"></i></div>
                    <div class="item-info">
                        <span class="item-title">${this.escapeHTML(item.name)}</span>
                        <div class="item-subtitle">
                            <span class="badge ${badgeClass}">${item.status}</span>
                            <span><i class="fa-solid fa-location-dot"></i> ${this.escapeHTML(item.location)}</span>
                        </div>
                    </div>
                </div>
                <div class="item-timestamp">${dateStr}</div>
            `;
            recentContainer.appendChild(itemEl);
        });
    },

    renderNotificationsList() {
        const container = document.getElementById('notifications-list-container');
        const badge = document.getElementById('noti-badge');
        container.innerHTML = '';

        const unreadCount = this.notifications.filter(n => !n.read).length;
        if (unreadCount > 0) {
            badge.classList.add('active');
        } else {
            badge.classList.remove('active');
        }

        if (this.notifications.length === 0) {
            container.innerHTML = '<div style="color: var(--text-muted); text-align: center; padding: 1.5rem; font-size: 0.85rem;">No notifications.</div>';
            return;
        }

        this.notifications.forEach(noti => {
            const item = document.createElement('div');
            item.className = `noti-item ${noti.read ? '' : 'unread'}`;
            item.addEventListener('click', async () => {
                noti.read = true;
                this.renderNotificationsList();
                if (noti.itemId) {
                    const matchItem = this.items.find(i => i.id === noti.itemId);
                    if (matchItem) this.openDetailModal(matchItem);
                }
            });

            item.innerHTML = `
                <div class="noti-icon"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
                <div class="noti-details">
                    <span class="noti-text">${noti.text}</span>
                    <span class="noti-time">${noti.timestamp}</span>
                </div>
            `;
            container.appendChild(item);
        });
    },

    renderMatchesFeed() {
        const matchesContainer = document.getElementById('matches-list-container');
        const countBadge = document.getElementById('matches-indicator-badge');
        matchesContainer.innerHTML = '';

        const matches = this.calculateSmartMatches();
        countBadge.textContent = `${matches.length} Matches`;
        
        if (matches.length === 0) {
            matchesContainer.innerHTML = `
                <div style="text-align: center; color: var(--text-muted); padding: 2rem;">
                    <i class="fa-solid fa-circle-info" style="font-size: 1.5rem; margin-bottom: 0.5rem; display: block;"></i>
                    No matches found yet. Add more items to trigger matchmaking.
                </div>`;
            return;
        }

        matches.slice(0, 3).forEach(match => {
            const card = document.createElement('div');
            card.className = 'match-card';
            
            card.innerHTML = `
                <div class="match-header">
                    <span class="match-score">${match.confidence}% Confidence Match</span>
                    <span class="item-timestamp">${match.categoryName}</span>
                </div>
                <div class="match-body">
                    <div class="match-route">
                        <div class="match-direction">
                            <label>Lost Report</label>
                            <span>${this.escapeHTML(match.lostItem.name)}</span>
                        </div>
                        <div class="match-arrow"><i class="fa-solid fa-right-left"></i></div>
                        <div class="match-direction">
                            <label>Found Catalog</label>
                            <span>${this.escapeHTML(match.foundItem.name)}</span>
                        </div>
                    </div>
                    <button class="view-match-btn" title="View items interaction" onclick="app.openDetailModal(app.items.find(i => i.id === '${match.foundItem.id}'))">
                        <i class="fa-solid fa-chevron-right"></i>
                    </button>
                </div>
            `;
            matchesContainer.appendChild(card);
        });
    },

    renderListingsTab() {
        const container = document.getElementById('listings-cards-container');
        if (!container) return;
        container.innerHTML = '';

        // Extract Filter values
        const searchVal = document.getElementById('search-listings-input').value.toLowerCase().trim();
        const categoryVal = document.getElementById('filter-category').value;
        const statusVal = document.querySelector('input[name="filter-status"]:checked').value;
        const locationVal = document.getElementById('filter-location').value.toLowerCase().trim();
        const sortVal = document.getElementById('sort-listings').value;

        // Apply filters
        let filtered = this.items.filter(item => {
            // Search text filter
            const matchesSearch = !searchVal || 
                item.name.toLowerCase().includes(searchVal) ||
                item.description.toLowerCase().includes(searchVal) ||
                (item.tags && item.tags.some(tag => tag.toLowerCase().includes(searchVal)));

            // Category filter
            const matchesCategory = categoryVal === 'all' || item.category === categoryVal;

            // Status filter
            let matchesStatus = false;
            if (statusVal === 'all') {
                matchesStatus = true;
            } else if (statusVal === 'lost') {
                matchesStatus = item.status === 'Lost';
            } else if (statusVal === 'found') {
                matchesStatus = item.status === 'Found';
            } else if (statusVal === 'claimed') {
                matchesStatus = item.status === 'Claimed' || item.status === 'Claimed - Verification Pending';
            }

            // Location filter
            const matchesLocation = !locationVal || item.location.toLowerCase().includes(locationVal);

            return matchesSearch && matchesCategory && matchesStatus && matchesLocation;
        });

        // Apply sorting
        if (sortVal === 'newest') {
            filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        } else if (sortVal === 'oldest') {
            filtered.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        } else if (sortVal === 'alphabetical') {
            filtered.sort((a, b) => a.name.localeCompare(b.name));
        }

        // Render card layouts
        if (filtered.length === 0) {
            container.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 4rem;">
                    <i class="fa-solid fa-folder-open" style="font-size: 3rem; margin-bottom: 1rem; display: block;"></i>
                    No cataloged items match the active filters.
                </div>`;
            return;
        }

        filtered.forEach(item => {
            const card = document.createElement('div');
            card.className = 'listing-card';
            card.setAttribute('role', 'button');
            card.setAttribute('aria-label', `Details for ${item.name}`);
            card.addEventListener('click', () => this.openDetailModal(item));

            const badgeClass = item.status === 'Lost' ? 'badge-lost' : (item.status === 'Found' ? 'badge-found' : (item.status.includes('Pending') ? 'badge-lost' : 'badge-claimed'));
            const dateStr = new Date(item.date).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });

            card.innerHTML = `
                <div class="card-img-container">
                    ${item.imageUrl ? `<img src="${item.imageUrl}" class="card-img" alt="${this.escapeHTML(item.name)} image">` : `<i class="card-placeholder-icon ${this.getCategoryIcon(item.category)}"></i>`}
                    <span class="card-badge badge ${badgeClass}">${item.status}</span>
                </div>
                <div class="card-details">
                    <h3 class="card-title">${this.escapeHTML(item.name)}</h3>
                    <p class="card-desc">${this.escapeHTML(item.description)}</p>
                    <div class="card-meta-list">
                        <div class="card-meta-item"><i class="fa-solid fa-location-dot"></i> <span>${this.escapeHTML(item.location)}</span></div>
                        <div class="card-meta-item"><i class="fa-solid fa-calendar-day"></i> <span>${dateStr}</span></div>
                    </div>
                </div>
            `;
            container.appendChild(card);
        });
    },

    // Dynamic SVG Charts Renderer
    renderAnalyticsCharts() {
        // 1. Timeline Chart
        const timelineSvg = document.getElementById('timeline-svg');
        if (timelineSvg) {
            timelineSvg.innerHTML = '';
            
            // Calculate date ranges: last 6 days
            const dates = [];
            for (let i = 5; i >= 0; i--) {
                const d = new Date();
                d.setDate(d.getDate() - i);
                dates.push(d.toISOString().substring(0, 10));
            }

            // Count lost/found per date
            const lostCounts = dates.map(dt => this.items.filter(item => item.date === dt && item.status === 'Lost').length);
            const foundCounts = dates.map(dt => this.items.filter(item => item.date === dt && item.status === 'Found').length);

            // Add simulated base if everything is 0 to make the chart look active
            const totalActivity = lostCounts.reduce((a,b)=>a+b, 0) + foundCounts.reduce((a,b)=>a+b, 0);
            if (totalActivity === 0) {
                // Add minor seed values for visualization
                lostCounts[0]=1; lostCounts[2]=2; lostCounts[4]=1;
                foundCounts[1]=2; foundCounts[3]=1; foundCounts[5]=3;
            }

            const width = 500;
            const height = 180;
            const padding = { top: 20, right: 30, bottom: 30, left: 30 };
            const chartWidth = width - padding.left - padding.right;
            const chartHeight = height - padding.top - padding.bottom;

            const maxCount = Math.max(4, ...lostCounts, ...foundCounts);

            // Draw Y Grid lines
            for (let i = 0; i <= 4; i++) {
                const y = padding.top + chartHeight - (i / 4) * chartHeight;
                const gridLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                gridLine.setAttribute('x1', padding.left);
                gridLine.setAttribute('y1', y);
                gridLine.setAttribute('x2', width - padding.right);
                gridLine.setAttribute('y2', y);
                gridLine.setAttribute('stroke', 'rgba(255, 255, 255, 0.05)');
                gridLine.setAttribute('stroke-dasharray', '4 4');
                timelineSvg.appendChild(gridLine);

                const yText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                yText.setAttribute('x', padding.left - 10);
                yText.setAttribute('y', y + 4);
                yText.setAttribute('fill', 'var(--text-muted)');
                yText.setAttribute('font-size', '9px');
                yText.setAttribute('text-anchor', 'end');
                yText.textContent = Math.round((i / 4) * maxCount);
                timelineSvg.appendChild(yText);
            }

            // Generate Path Coordinates helper
            const getCoordinates = (counts) => {
                return counts.map((count, index) => {
                    const x = padding.left + (index / (dates.length - 1)) * chartWidth;
                    const y = padding.top + chartHeight - (count / maxCount) * chartHeight;
                    return { x, y };
                });
            };

            const lostCoords = getCoordinates(lostCounts);
            const foundCoords = getCoordinates(foundCounts);

            // Draw paths
            const drawLine = (coords, color, glowClass) => {
                const pathD = coords.reduce((acc, coord, idx) => {
                    return acc + (idx === 0 ? `M ${coord.x} ${coord.y}` : ` L ${coord.x} ${coord.y}`);
                }, '');

                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', pathD);
                path.setAttribute('fill', 'none');
                path.setAttribute('stroke', color);
                path.setAttribute('stroke-width', '3');
                path.setAttribute('stroke-linecap', 'round');
                path.setAttribute('stroke-linejoin', 'round');
                path.style.filter = `drop-shadow(0 0 6px ${color}80)`;
                timelineSvg.appendChild(path);

                // Draw Dots
                coords.forEach((coord, idx) => {
                    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                    dot.setAttribute('cx', coord.x);
                    dot.setAttribute('cy', coord.y);
                    dot.setAttribute('r', '4');
                    dot.setAttribute('fill', '#0a0c10');
                    dot.setAttribute('stroke', color);
                    dot.setAttribute('stroke-width', '2');
                    dot.style.cursor = 'pointer';

                    // Hover effects
                    dot.addEventListener('mouseenter', () => {
                        dot.setAttribute('r', '6');
                    });
                    dot.addEventListener('mouseleave', () => {
                        dot.setAttribute('r', '4');
                    });

                    timelineSvg.appendChild(dot);
                });
            };

            drawLine(lostCoords, 'var(--color-lost)');
            drawLine(foundCoords, 'var(--color-found)');

            // Draw X labels
            dates.forEach((dt, index) => {
                const x = padding.left + (index / (dates.length - 1)) * chartWidth;
                const formattedDate = new Date(dt).toLocaleDateString([], { month: 'short', day: 'numeric' });
                
                const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                label.setAttribute('x', x);
                label.setAttribute('y', height - 8);
                label.setAttribute('fill', 'var(--text-muted)');
                label.setAttribute('font-size', '9px');
                label.setAttribute('text-anchor', 'middle');
                label.textContent = formattedDate;
                timelineSvg.appendChild(label);
            });
        }

        // 2. Categories Pie Chart
        const categoriesSvg = document.getElementById('categories-svg');
        const tooltip = document.getElementById('chart-pie-tooltip');
        if (categoriesSvg) {
            categoriesSvg.innerHTML = '';
            
            const categories = ['electronics', 'wallets', 'keys', 'documents', 'clothing', 'pets', 'others'];
            const counts = categories.map(cat => this.items.filter(item => item.category === cat).length);
            const total = counts.reduce((a, b) => a + b, 0);

            const colors = {
                electronics: '#00f0ff',
                wallets: '#f43f5e',
                keys: '#a855f7',
                documents: '#eab308',
                clothing: '#3b82f6',
                pets: '#10b981',
                others: '#ec4899'
            };

            if (total === 0) {
                // Render placeholder empty state
                const emptyRing = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                emptyRing.setAttribute('cx', '80');
                emptyRing.setAttribute('cy', '80');
                emptyRing.setAttribute('r', '60');
                emptyRing.setAttribute('fill', 'none');
                emptyRing.setAttribute('stroke', 'rgba(255, 255, 255, 0.05)');
                emptyRing.setAttribute('stroke-width', '24');
                categoriesSvg.appendChild(emptyRing);

                const centerText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                centerText.setAttribute('x', '80');
                centerText.setAttribute('y', '83');
                centerText.setAttribute('fill', 'var(--text-muted)');
                centerText.setAttribute('font-size', '10px');
                centerText.setAttribute('text-anchor', 'middle');
                centerText.textContent = 'No data';
                categoriesSvg.appendChild(centerText);
                return;
            }

            let startAngle = 0;
            const cx = 80;
            const cy = 80;
            const r = 55;
            const strokeWidth = 20;

            categories.forEach((cat, index) => {
                const count = counts[index];
                if (count === 0) return;

                const sliceAngle = (count / total) * 360;
                const endAngle = startAngle + sliceAngle;

                // Convert to radians
                const radStart = (startAngle - 90) * Math.PI / 180;
                const radEnd = (endAngle - 90) * Math.PI / 180;

                // Path coordinates
                const x1 = cx + r * Math.cos(radStart);
                const y1 = cy + r * Math.sin(radStart);
                const x2 = cx + r * Math.cos(radEnd);
                const y2 = cy + r * Math.sin(radEnd);

                const largeArc = sliceAngle > 180 ? 1 : 0;

                // Draw path as thick ring section
                const d = `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`;

                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', d);
                path.setAttribute('fill', 'none');
                path.setAttribute('stroke', colors[cat]);
                path.setAttribute('stroke-width', strokeWidth);
                path.style.transition = 'stroke-width 0.2s, filter 0.2s';
                path.style.cursor = 'pointer';

                // Interactivity
                path.addEventListener('mouseenter', (e) => {
                    path.setAttribute('stroke-width', strokeWidth + 4);
                    path.style.filter = `drop-shadow(0 0 5px ${colors[cat]}80)`;
                    if (tooltip) {
                        tooltip.style.display = 'block';
                        tooltip.innerHTML = `<strong>${app.capitalize(cat)}</strong>: ${count} (${Math.round((count/total)*100)}%)`;
                    }
                });

                path.addEventListener('mousemove', (e) => {
                    if (tooltip) {
                        const rect = categoriesSvg.getBoundingClientRect();
                        tooltip.style.left = `${e.clientX - rect.left + 15}px`;
                        tooltip.style.top = `${e.clientY - rect.top - 15}px`;
                    }
                });

                path.addEventListener('mouseleave', () => {
                    path.setAttribute('stroke-width', strokeWidth);
                    path.style.filter = 'none';
                    if (tooltip) tooltip.style.display = 'none';
                });

                categoriesSvg.appendChild(path);
                startAngle = endAngle;
            });
        }
    },

    // Live Email Mock Inbox simulation panel updater
    renderEmailsPanel() {
        const container = document.getElementById('emails-list-container');
        const badge = document.getElementById('email-badge');
        if (!container) return;
        container.innerHTML = '';

        const count = this.emails.length;
        if (count > 0) {
            badge.textContent = count;
            badge.classList.add('active');
        } else {
            badge.textContent = '';
            badge.classList.remove('active');
        }

        if (count === 0) {
            container.innerHTML = '<div style="color: var(--text-muted); text-align: center; padding: 2rem; font-size: 0.85rem;">No emails dispatched yet. Trigger matchmaking to mock deliver alerts.</div>';
            return;
        }

        this.emails.forEach(email => {
            const el = document.createElement('div');
            el.className = 'noti-item';
            el.style.cssText = 'border-bottom: 1px solid var(--glass-border); padding: 0.85rem; display: flex; flex-direction: column; align-items: flex-start; gap: 0.25rem;';
            el.innerHTML = `
                <div style="display:flex; justify-content:space-between; width:100%; font-size:0.7rem; color:var(--text-muted);">
                    <span style="color:var(--accent-blue); font-weight:600;"><i class="fa-solid fa-paper-plane"></i> To: ${this.escapeHTML(email.toEmail)}</span>
                    <span>${email.timestamp}</span>
                </div>
                <strong style="font-size:0.85rem; color:var(--text-primary); margin-top: 0.2rem;">${this.escapeHTML(email.subject)}</strong>
                <p style="font-size:0.75rem; color:var(--text-secondary); line-height:1.45; margin-top: 0.15rem; white-space: pre-wrap;">${this.escapeHTML(email.body)}</p>
            `;
            container.appendChild(el);
        });
    },

    // Claims Portal Admin View
    renderAdminTab() {
        const tbody = document.getElementById('admin-claims-tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        if (this.claims.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 3rem;">No claim submissions available in registry database.</td></tr>';
            return;
        }

        this.claims.forEach(claim => {
            const tr = document.createElement('tr');
            tr.style.borderBottom = '1px solid var(--glass-border)';

            // Fetch matching item details
            const item = this.items.find(i => i.id === claim.itemId);
            const itemName = item ? item.name : 'Unknown Item';

            const dateStr = new Date(claim.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

            let statusBadge = '';
            if (claim.status === 'Pending') {
                statusBadge = '<span class="badge badge-lost">Pending Review</span>';
            } else if (claim.status === 'Approved') {
                statusBadge = '<span class="badge badge-found">Approved</span>';
            } else {
                statusBadge = '<span class="badge" style="background:#5e6b7e; color:#fff;">Rejected</span>';
            }

            let actionButtons = '';
            if (claim.status === 'Pending') {
                actionButtons = `
                    <button class="btn btn-primary" onclick="app.adminApproveClaim('${claim.id}')" style="font-size:0.7rem; padding:0.3rem 0.6rem; border-radius:4px; margin-right: 0.35rem; background: var(--color-found); border-color: var(--color-found); color: #000;"><i class="fa-solid fa-check"></i> Approve</button>
                    <button class="btn btn-secondary" onclick="app.adminDeclineClaim('${claim.id}')" style="font-size:0.7rem; padding:0.3rem 0.6rem; border-radius:4px; background: rgba(255,255,255,0.02); border-color: var(--glass-border);"><i class="fa-solid fa-times"></i> Decline</button>
                `;
            } else {
                actionButtons = '<span style="color:var(--text-muted); font-size:0.75rem;"><i class="fa-solid fa-lock"></i> Finalized</span>';
            }

            tr.innerHTML = `
                <td style="padding: 1rem; font-family: monospace; font-size:0.75rem;">${claim.id}</td>
                <td style="padding: 1rem; font-weight:600;">${this.escapeHTML(itemName)}</td>
                <td style="padding: 1rem; color: var(--accent-blue);">${this.escapeHTML(claim.claimerUsername)}</td>
                <td style="padding: 1rem; max-width: 250px; font-size:0.8rem; color:var(--text-secondary); line-height:1.4;">${this.escapeHTML(claim.verificationDetails)}</td>
                <td style="padding: 1rem; font-size:0.8rem; color:var(--text-muted);">${dateStr}</td>
                <td style="padding: 1rem;">${statusBadge}</td>
                <td style="padding: 1rem; text-align: right;">${actionButtons}</td>
            `;
            tbody.appendChild(tr);
        });
    },

    async adminApproveClaim(claimId) {
        if (!confirm('Are you sure you want to APPROVE this claim and reunite the item?')) return;
        try {
            const res = await fetch(this.api(`/api/claims/${claimId}/approve`), { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                this.showToast('Claim Approved', 'Reunion recorded! Database updated.', 'success');
                this.fetchData();
            }
        } catch (e) {
            console.error("Error approving claim", e);
            this.showToast('Network Error', 'Failed to approve claim.', 'error');
        }
    },

    async adminDeclineClaim(claimId) {
        if (!confirm('Are you sure you want to DECLINE this verification claim?')) return;
        try {
            const res = await fetch(this.api(`/api/claims/${claimId}/decline`), { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                this.showToast('Claim Declined', 'Verification proof rejected. Item restored to previous status.', 'info');
                this.fetchData();
            }
        } catch (e) {
            console.error("Error declining claim", e);
            this.showToast('Network Error', 'Failed to decline claim.', 'error');
        }
    },

    // Client-side local smart matches calculation (for listing detail highlights)
    calculateSmartMatches() {
        const matches = [];
        const lostItems = this.items.filter(i => i.status === 'Lost');
        const foundItems = this.items.filter(i => i.status === 'Found');

        lostItems.forEach(lost => {
            foundItems.forEach(found => {
                let score = 0;

                if (lost.category === found.category) {
                    score += 35;
                } else {
                    return;
                }

                const lostTokens = lost.name.toLowerCase().split(/\s+/).filter(t => t.length > 2);
                const foundTokens = found.name.toLowerCase().split(/\s+/).filter(t => t.length > 2);
                let titleMatches = 0;
                lostTokens.forEach(t => {
                    if (foundTokens.includes(t)) titleMatches++;
                });
                if (lostTokens.length > 0) {
                    score += Math.min(30, (titleMatches / lostTokens.length) * 30);
                }

                const lostTags = lost.tags ? lost.tags.map(t => t.toLowerCase()) : [];
                const foundTags = found.tags ? found.tags.map(t => t.toLowerCase()) : [];
                let tagMatches = 0;
                lostTags.forEach(t => {
                    if (foundTags.includes(t)) tagMatches++;
                });
                if (lostTags.length > 0) {
                    score += Math.min(20, (tagMatches / lostTags.length) * 20);
                }

                const lostLoc = lost.location.toLowerCase();
                const foundLoc = found.location.toLowerCase();
                const locationWords = ['library', 'gym', 'park', 'cafeteria', 'mall', 'subway', 'station', 'building', 'room'];
                locationWords.forEach(word => {
                    if (lostLoc.includes(word) && foundLoc.includes(word)) {
                        score += 15;
                    }
                });

                const finalScore = Math.min(100, Math.round(score));
                if (finalScore >= 45) {
                    matches.push({
                        lostItem: lost,
                        foundItem: found,
                        confidence: finalScore,
                        categoryName: this.capitalize(lost.category)
                    });
                }
            });
        });

        return matches.sort((a, b) => b.confidence - a.confidence);
    },

    // Modal triggers
    openModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.add('active');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
        }
    },

    closeModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
        }
    },

    openReportModal(defaultStatus = 'Lost') {
        const form = document.getElementById('form-report-item');
        if (form) form.reset();
        
        // Reset category visual options
        const imageOptions = document.querySelectorAll('#report-image-picker .image-option');
        imageOptions.forEach(o => o.classList.remove('selected'));
        if (imageOptions[0]) imageOptions[0].classList.add('selected');
        this.selectedImageCategory = 'default';
        this.selectedLocation = null;

        // Reset tag suggestions container
        const tagsContainer = document.getElementById('tag-recommendations-container');
        if (tagsContainer) tagsContainer.innerHTML = '';

        if (defaultStatus === 'Lost') {
            const lostRadio = document.getElementById('report-status-lost');
            if (lostRadio) lostRadio.checked = true;
            this.toggleFormLabels('Lost');
        } else {
            const foundRadio = document.getElementById('report-status-found');
            if (foundRadio) foundRadio.checked = true;
            this.toggleFormLabels('Found');
        }

        // Set default date to today
        const dateInput = document.getElementById('input-date');
        if (dateInput) dateInput.value = new Date().toISOString().substring(0, 10);

        // Prepopulate reporter user contact name/info if logged in
        const nameInput = document.getElementById('input-contact-name');
        const infoInput = document.getElementById('input-contact-info');
        if (this.currentUser) {
            if (nameInput) nameInput.value = this.currentUser.fullName;
            if (infoInput) infoInput.value = this.currentUser.email;
        }

        this.openModal('modal-report-item');
        
        // Render Map Grid
        setTimeout(() => this.drawReportMap(), 200);
    },

    toggleFormLabels(status) {
        const dateLbl = document.getElementById('label-date-field');
        const locLbl = document.getElementById('label-location-field');
        const titleHeader = document.getElementById('report-modal-header-title');

        if (status === 'Lost') {
            if (dateLbl) dateLbl.textContent = 'Date Lost';
            if (locLbl) locLbl.textContent = 'Location Lost';
            if (titleHeader) titleHeader.textContent = 'Report a Lost Item';
        } else {
            if (dateLbl) dateLbl.textContent = 'Date Found';
            if (locLbl) locLbl.textContent = 'Location Found';
            if (titleHeader) titleHeader.textContent = 'Report a Found Item';
        }
    },

    // HTML5 Canvas Map Renderer inside Report Form with Loss Hotspot Heatmap
    drawReportMap() {
        const canvas = document.getElementById('report-map-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Draw Cyber Grid Lines
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        const gridSize = 25;
        for (let x = 0; x < canvas.width; x += gridSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
        }
        for (let y = 0; y < canvas.height; y += gridSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
        }

        // Draw loss density hotspots (Heatmap overlays)
        this.mapLocations.forEach(loc => {
            // Count items reported lost in this location node
            const matchesCount = this.items.filter(item => 
                item.status === 'Lost' && item.location.toLowerCase().includes(loc.name.split(' ')[0].toLowerCase())
            ).length;

            if (matchesCount > 0) {
                // Proportional glow circle based on frequency
                const heatRadius = loc.radius + (matchesCount * 12);
                
                // Draw soft radial glow gradient
                const grad = ctx.createRadialGradient(loc.x, loc.y, 4, loc.x, loc.y, heatRadius);
                grad.addColorStop(0, 'rgba(255, 59, 48, 0.45)');
                grad.addColorStop(0.3, 'rgba(255, 59, 48, 0.2)');
                grad.addColorStop(1, 'rgba(255, 59, 48, 0)');
                
                ctx.beginPath();
                ctx.arc(loc.x, loc.y, heatRadius, 0, 2*Math.PI);
                ctx.fillStyle = grad;
                ctx.fill();

                // Draw heat border
                ctx.beginPath();
                ctx.arc(loc.x, loc.y, heatRadius - 4, 0, 2*Math.PI);
                ctx.strokeStyle = 'rgba(255, 59, 48, 0.08)';
                ctx.stroke();
            }
        });

        // Draw Location Nodes
        this.mapLocations.forEach(loc => {
            const isSelected = this.selectedLocation && this.selectedLocation.name === loc.name;
            
            // Draw Range circles
            ctx.beginPath();
            ctx.arc(loc.x, loc.y, loc.radius, 0, 2*Math.PI);
            ctx.fillStyle = isSelected ? 'rgba(0, 240, 255, 0.15)' : 'rgba(255,255,255,0.02)';
            ctx.strokeStyle = isSelected ? '#00f0ff' : 'rgba(255,255,255,0.08)';
            ctx.lineWidth = isSelected ? 2 : 1;
            ctx.fill();
            ctx.stroke();

            // Center Pin Point
            ctx.beginPath();
            ctx.arc(loc.x, loc.y, 4, 0, 2*Math.PI);
            ctx.fillStyle = isSelected ? '#00f0ff' : loc.color;
            ctx.fill();

            // Text Label
            ctx.fillStyle = isSelected ? '#ffffff' : '#94a3b8';
            ctx.font = isSelected ? 'bold 9px sans-serif' : '9px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(loc.name.split(' ')[0], loc.x, loc.y - loc.radius - 4);
        });
    },

    handleReportMapClick(e) {
        const canvas = document.getElementById('report-map-canvas');
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        
        // Scaled coordinates
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const clickX = (e.clientX - rect.left) * scaleX;
        const clickY = (e.clientY - rect.top) * scaleY;

        let closest = null;
        let minDist = 99999;

        this.mapLocations.forEach(loc => {
            const dx = loc.x - clickX;
            const dy = loc.y - clickY;
            const dist = Math.sqrt(dx*dx + dy*dy);
            
            if (dist < loc.radius + 10 && dist < minDist) {
                minDist = dist;
                closest = loc;
            }
        });

        if (closest) {
            this.selectedLocation = closest;
            const locInput = document.getElementById('input-location');
            if (locInput) locInput.value = closest.name;
            this.drawReportMap();
            this.showToast('Location Selected', `Coordinates pinned to: ${closest.name}`, 'info');
        }
    },

    // HTML5 Canvas Map Pin in Details Modal
    drawDetailMap(locationName) {
        const canvas = document.getElementById('detail-map-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Cyber Grid Lines
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        const gridSize = 20;
        for (let x = 0; x < canvas.width; x += gridSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
        }
        for (let y = 0; y < canvas.height; y += gridSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
        }

        // Draw Map Nodes
        this.mapLocations.forEach(loc => {
            const matchesLocation = locationName && locationName.includes(loc.name.split(' ')[0]);
            
            ctx.beginPath();
            ctx.arc(loc.x, loc.y - 10, loc.radius - 4, 0, 2*Math.PI);
            ctx.fillStyle = matchesLocation ? 'rgba(0, 240, 255, 0.12)' : 'rgba(255,255,255,0.01)';
            ctx.strokeStyle = matchesLocation ? '#00f0ff' : 'rgba(255,255,255,0.05)';
            ctx.lineWidth = matchesLocation ? 2 : 1;
            ctx.fill();
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(loc.x, loc.y - 10, 3, 0, 2*Math.PI);
            ctx.fillStyle = matchesLocation ? '#00f0ff' : '#475569';
            ctx.fill();

            // Pulse ring animation simulation
            if (matchesLocation) {
                ctx.beginPath();
                ctx.arc(loc.x, loc.y - 10, loc.radius + 2, 0, 2*Math.PI);
                ctx.strokeStyle = 'rgba(0, 240, 255, 0.3)';
                ctx.stroke();
            }

            ctx.fillStyle = matchesLocation ? '#ffffff' : '#64748b';
            ctx.font = '8px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(loc.name.split(' ')[0], loc.x, loc.y - loc.radius - 12);
        });
    },

    // Dynamic Tag Recommendations
    updateTagRecommendations() {
        const nameVal = document.getElementById('input-item-name').value.toLowerCase();
        const descVal = document.getElementById('input-description').value.toLowerCase();
        const catVal = document.getElementById('input-category').value;
        const tagsInput = document.getElementById('input-tags');
        const container = document.getElementById('tag-recommendations-container');
        
        if (!container) return;
        container.innerHTML = '';

        const currentTags = tagsInput ? tagsInput.value.split(',').map(t => t.trim().toLowerCase()) : [];
        const suggestions = new Set();

        // 1. Suggest tags based on category select
        if (catVal && this.tagVocabulary[catVal]) {
            this.tagVocabulary[catVal].slice(0, 4).forEach(t => suggestions.add(t));
        }

        // 2. Scan title and description text for matching keywords
        Object.keys(this.tagVocabulary).forEach(cat => {
            this.tagVocabulary[cat].forEach(keyword => {
                if (nameVal.includes(keyword) || descVal.includes(keyword)) {
                    suggestions.add(keyword);
                }
            });
        });

        // Render remaining recommended suggestions
        suggestions.forEach(suggest => {
            if (!currentTags.includes(suggest)) {
                const badge = document.createElement('span');
                badge.className = 'badge badge-claimed';
                badge.style.cssText = 'cursor:pointer; font-size:0.65rem; padding:0.15rem 0.4rem; border:1px solid rgba(0, 240, 255, 0.2); background:rgba(0,240,255,0.03); color:#00f0ff; border-radius:4px;';
                badge.innerHTML = `<i class="fa-solid fa-plus" style="font-size:0.55rem; margin-right:0.15rem;"></i> ${suggest}`;
                
                badge.addEventListener('click', () => {
                    const currentVal = tagsInput.value.trim();
                    if (currentVal === '') {
                        tagsInput.value = suggest;
                    } else {
                        tagsInput.value = `${currentVal}, ${suggest}`;
                    }
                    this.updateTagRecommendations();
                });
                
                container.appendChild(badge);
            }
        });
    },

    // User Login / Signup Modal Controllers
    openLoginModal() {
        const usernameInput = document.getElementById('login-username');
        const nameInput = document.getElementById('login-fullname');
        const emailInput = document.getElementById('login-email');
        
        if (usernameInput) usernameInput.value = '';
        if (nameInput) nameInput.value = '';
        if (emailInput) emailInput.value = '';
        
        this.openModal('modal-login');
    },

    async handleLoginSubmit(event) {
        event.preventDefault();
        const username = document.getElementById('login-username').value.trim();
        const fullName = document.getElementById('login-fullname').value.trim();
        const email = document.getElementById('login-email').value.trim();

        if (!username) return;

        try {
            const res = await fetch(this.api('/api/login'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, fullName, email })
            });
            const user = await res.json();
            
            this.currentUser = user;
            localStorage.setItem('reunite_user', JSON.stringify(user));
            
            this.closeModal('modal-login');
            this.updateUserUI();
            this.showToast('Login Successful', `Signed in as ${user.fullName}`, 'success');
            
            // Switch away from admin if user is no longer admin
            if (user.username !== 'admin' && this.activeTab === 'admin') {
                this.switchTab('dashboard');
            }

            // Re-render
            this.fetchData();
        } catch (e) {
            console.error("Login verification failed", e);
            this.showToast('Login Error', 'Failed connection to credentials database.', 'error');
        }
    },

    logoutUser() {
        if (confirm(`Do you want to log out from account ${this.currentUser.fullName}?`)) {
            this.currentUser = null;
            localStorage.removeItem('reunite_user');
            this.updateUserUI();
            this.showToast('Signed Out', 'You have logged out of the session.', 'info');
            
            // Switch away from admin if logged out
            if (this.activeTab === 'admin') {
                this.switchTab('dashboard');
            }

            this.renderAll();
        }
    },

    updateUserUI() {
        const profileBadge = document.getElementById('user-profile-badge');
        const loginBtn = document.getElementById('btn-login-trigger');
        const nameLbl = document.getElementById('user-display-name');
        const adminLink = document.getElementById('nav-admin-link');

        if (this.currentUser) {
            if (profileBadge) profileBadge.style.display = 'flex';
            if (loginBtn) loginBtn.style.display = 'none';
            if (nameLbl) nameLbl.textContent = this.currentUser.fullName;

            if (this.currentUser.username === 'admin') {
                if (adminLink) adminLink.style.display = 'block';
            } else {
                if (adminLink) adminLink.style.display = 'none';
            }
        } else {
            if (profileBadge) profileBadge.style.display = 'none';
            if (loginBtn) loginBtn.style.display = 'block';
            if (adminLink) adminLink.style.display = 'none';
        }
    },

    // Submit report to REST API
    async handleReportSubmission() {
        const name = document.getElementById('input-item-name').value.trim();
        const category = document.getElementById('input-category').value;
        const date = document.getElementById('input-date').value;
        const description = document.getElementById('input-description').value.trim();
        const location = document.getElementById('input-location').value.trim();
        const contactName = document.getElementById('input-contact-name').value.trim();
        const contactInfo = document.getElementById('input-contact-info').value.trim();
        const tagsInput = document.getElementById('input-tags').value;
        const status = document.querySelector('input[name="report-status"]:checked').value;

        // Split tags by comma
        const tags = tagsInput ? tagsInput.split(',').map(t => t.trim().toLowerCase()).filter(t => t.length > 0) : [];

        // Determine image URL
        const imageUrl = this.categoryImages[this.selectedImageCategory] || this.categoryImages.default;

        const newItem = {
            name,
            category,
            status,
            date,
            description,
            location,
            contactName,
            contactInfo,
            tags,
            imageUrl,
            reporterUser: this.currentUser ? this.currentUser.username : 'guest'
        };

        try {
            const res = await fetch(this.api('/api/items'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newItem)
            });
            const savedItem = await res.json();
            
            // Add to state locally just in case, WS state_updated will sync it anyway
            if (!this.items.some(i => i.id === savedItem.id)) {
                this.items.push(savedItem);
            }
            
            this.closeModal('modal-report-item');
            this.showToast('Report Logged', `Your ${status.toLowerCase()} report was successfully created.`, 'success');
            this.fetchData();
        } catch (e) {
            console.error("Failed submitting item report", e);
            this.showToast('Network Error', 'Item submission failed.', 'error');
        }
    },

    // Detail Modal Details population
    openDetailModal(item) {
        this.currentDetailItem = item;

        const imgBox = document.getElementById('detail-img-container');
        if (item.imageUrl) {
            imgBox.innerHTML = `<img src="${item.imageUrl}" alt="${this.escapeHTML(item.name)} photo">`;
        } else {
            imgBox.innerHTML = `<i class="${this.getCategoryIcon(item.category)}"></i>`;
        }

        // Status badges
        const statusBadge = document.getElementById('detail-status-badge');
        statusBadge.textContent = item.status;
        statusBadge.className = 'badge'; // reset
        if (item.status === 'Lost') statusBadge.classList.add('badge-lost');
        if (item.status === 'Found') statusBadge.classList.add('badge-found');
        if (item.status.includes('Claimed') || item.status.includes('Pending')) statusBadge.classList.add('badge-claimed');

        document.getElementById('detail-category-badge').textContent = this.capitalize(item.category);
        document.getElementById('detail-title').textContent = item.name;
        document.getElementById('detail-desc').textContent = item.description;
        document.getElementById('detail-date').textContent = new Date(item.date).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
        document.getElementById('detail-location').textContent = item.location;
        document.getElementById('detail-contact-name').textContent = item.contactName;
        document.getElementById('detail-contact-info').textContent = item.contactInfo;

        // Render Canvas coordinate map if it matches a location node
        const detailMapSec = document.getElementById('detail-map-section');
        if (detailMapSec) {
            detailMapSec.style.display = 'block';
            setTimeout(() => this.drawDetailMap(item.location), 200);
        }

        // Smart matches hints
        const matchHint = document.getElementById('detail-matchmaking-hint');
        matchHint.style.display = 'none';

        if (!item.status.includes('Claimed') && !item.status.includes('Pending')) {
            const matches = this.calculateSmartMatches();
            const hit = matches.find(m => m.lostItem.id === item.id || m.foundItem.id === item.id);
            if (hit) {
                const targetName = hit.lostItem.id === item.id ? hit.foundItem.name : hit.lostItem.name;
                matchHint.className = 'match-card';
                matchHint.style.display = 'block';
                matchHint.style.border = '1px solid rgba(0, 240, 255, 0.4)';
                matchHint.innerHTML = `
                    <div style="font-size:0.8rem; color:var(--accent-blue); font-weight:700; margin-bottom:0.25rem;">
                        <i class="fa-solid fa-wand-magic-sparkles"></i> REUNITE MATCH RECOMMENDATION
                    </div>
                    <div style="font-size:0.85rem;">
                        <strong>${hit.confidence}% match</strong> with cataloged item: 
                        <span class="text-link" onclick="app.closeModal('modal-item-detail'); setTimeout(() => app.openDetailModal(app.items.find(i => i.id === '${hit.lostItem.id === item.id ? hit.foundItem.id : hit.lostItem.id}')), 250)">
                            ${this.escapeHTML(targetName)}
                        </span>
                    </div>
                `;
            }
        }

        // Actions Panels Buttons
        const actionsPanel = document.getElementById('detail-actions-panel');
        actionsPanel.innerHTML = '';

        if (item.status === 'Lost') {
            actionsPanel.innerHTML = `
                <button class="btn btn-secondary" onclick="app.closeModal('modal-item-detail')">Close</button>
                <button class="btn btn-primary" onclick="app.initiateClaim()"><i class="fa-solid fa-envelope"></i> Send Message / Found Match</button>
            `;
        } else if (item.status === 'Found') {
            actionsPanel.innerHTML = `
                <button class="btn btn-secondary" onclick="app.closeModal('modal-item-detail')">Close</button>
                <button class="btn btn-primary" onclick="app.initiateClaim()"><i class="fa-solid fa-shield-halved"></i> Claim This Item</button>
            `;
        } else {
            actionsPanel.innerHTML = `
                <button class="btn btn-secondary" style="width: 100%;" onclick="app.closeModal('modal-item-detail')">Close Details</button>
            `;
        }

        this.openModal('modal-item-detail');
    },

    // Claim triggers
    initiateClaim() {
        if (!this.currentUser) {
            this.showToast('Session Verification Required', 'Please login before processing claims.', 'error');
            this.openLoginModal();
            return;
        }
        
        this.closeModal('modal-item-detail');
        setTimeout(() => {
            document.getElementById('input-claim-verification').value = '';
            this.openModal('modal-claim-item');
        }, 300);
    },

    async handleClaimSubmission() {
        const text = document.getElementById('input-claim-verification').value.trim();
        if (!text) {
            this.showToast('Form Error', 'Please enter verification details to process the claim.', 'error');
            return;
        }

        if (this.currentDetailItem) {
            try {
                const res = await fetch(this.api(`/api/items/${this.currentDetailItem.id}/claim`), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        claimerUsername: this.currentUser.username,
                        verificationDetails: text
                    })
                });
                const result = await res.json();
                
                if (result.success) {
                    this.closeModal('modal-claim-item');
                    this.showToast('Verification Sent', 'Your verification claim has been submitted to admin panel.', 'success');
                    this.fetchData();
                }
            } catch (e) {
                console.error("Failed submitting claim", e);
                this.showToast('Network Error', 'Verification claim upload failed.', 'error');
            }
        }
    },

    // Toast alerts helper
    showToast(title, message, type = 'info') {
        const container = document.getElementById('toast-container-element');
        if (!container) return;
        
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        let icon = 'fa-circle-info';
        if (type === 'success') icon = 'fa-circle-check';
        if (type === 'error') icon = 'fa-triangle-exclamation';

        toast.innerHTML = `
            <i class="fa-solid ${icon}"></i>
            <div class="toast-content">
                <div class="toast-title">${this.escapeHTML(title)}</div>
                <div class="toast-msg">${this.escapeHTML(message)}</div>
            </div>
        `;
        container.appendChild(toast);

        setTimeout(() => {
            toast.style.animation = 'toastSlideOut 0.3s ease-out forwards';
            setTimeout(() => {
                toast.remove();
            }, 300);
        }, 3700);
    },

    triggerNotificationsBadge(show) {
        const badge = document.getElementById('noti-badge');
        if (!badge) return;
        if (show) {
            badge.classList.add('active');
        } else {
            badge.classList.remove('active');
        }
    },

    triggerEmailsBadge(show) {
        const badge = document.getElementById('email-badge');
        if (!badge) return;
        if (show) {
            badge.classList.add('active');
        } else {
            badge.classList.remove('active');
        }
    },

    // Helper functions
    getCategoryIcon(cat) {
        const icons = {
            electronics: 'fa-solid fa-laptop-code',
            wallets: 'fa-solid fa-wallet',
            keys: 'fa-solid fa-key',
            documents: 'fa-solid fa-file-invoice',
            clothing: 'fa-solid fa-shirt',
            pets: 'fa-solid fa-dog',
            others: 'fa-solid fa-icons'
        };
        return icons[cat] || 'fa-solid fa-circle-question';
    },

    capitalize(str) {
        if (!str) return '';
        return str.charAt(0).toUpperCase() + str.slice(1);
    },

    escapeHTML(str) {
        if (!str) return '';
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
};

// Start application on page load
document.addEventListener('DOMContentLoaded', () => {
    app.init();
});
