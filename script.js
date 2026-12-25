// BARE MINIMUM Static Website Core Script

// API URL selection based on current hostname
const apiUrl = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://localhost:8080'
    : 'https://bareminimum-production.up.railway.app';

// 1. Vending Machine Data Set (loaded dynamically from database)
let dispenserLocations = [];

function formatLocationThaiDate(isoStr) {
    if (!isoStr) return '';
    const clean = String(isoStr).slice(0, 10);
    const parts = clean.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return isoStr;
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const mName = months[parts[1] - 1] || '';
    return `${parts[2]} ${mName} ${parts[0] + 543}`;
}

function formatLocationPublishPeriod(startISO, endISO) {
    const start = formatLocationThaiDate(startISO);
    const end = formatLocationThaiDate(endISO);
    if (start && end) return `เปิดให้บริการ: ${start} – ${end}`;
    if (end) return `เปิดให้บริการถึงวันที่ ${end}`;
    if (start) return `เริ่มเปิดให้บริการตั้งแต่ ${start}`;
    return '';
}

// Async function to fetch locations from backend API
async function loadDispenserLocations() {
    try {
        const response = await fetch(`${apiUrl}/api/machines`);
        if (!response.ok) throw new Error("Failed to fetch from backend");
        const data = await response.json();
        
        if (Array.isArray(data)) {
            dispenserLocations = data.map(m => ({
                id: m.id,
                name: m.name,
                locationType: m.location_type,
                address: m.address,
                description: m.description || "ตู้จ่ายผ้าอนามัย BARE MINIMUM พร้อมให้บริการรับฟรีสำหรับสมาชิก",
                lat: m.lat,
                lon: m.lon,
                googleMapsUrl: m.google_maps_url || (m.lat && m.lon ? `https://www.google.com/maps/search/?api=1&query=${m.lat},${m.lon}` : ""),
                publishedStartDate: m.published_start_date || "",
                publishedEndDate: m.published_end_date || ""
            }));
            console.log("Loaded locations from backoffice API:", dispenserLocations);
        }
    } catch (err) {
        console.error("Backend API not reachable. Unable to load dispenser locations.", err);
    }
}

let map;
let mapMarkers = [];

// 2. Initialize Longdo Map
function initMap() {
    const mapContainer = document.getElementById('map');
    if (!mapContainer) return;

    try {
        // Create the map object centered on central Bangkok
        map = new longdo.Map({
            placeholder: mapContainer,
            location: { lon: 100.53, lat: 13.74 },
            zoom: 13
        });

        // Add UI constraints safely
        try {
            if (map && map.Ui) {
                if (map.Ui.Zoombar) map.Ui.Zoombar.visible(true);
                if (map.Ui.Geolocation) map.Ui.Geolocation.visible(false);
                if (map.Ui.DPad) map.Ui.DPad.visible(false);
            }
        } catch (uiError) {
            console.warn("Failed to set map UI settings:", uiError);
        }

        // Wait until map is ready before adding markers
        map.Event.bind('ready', function() {
            // Plot all dispenser markers
            dispenserLocations.forEach(location => {
                try {
                    console.log("Plotting marker:", location.name, "at lat:", location.lat, "lon:", location.lon);
                    if (location.lat === null || location.lon === null || location.lat === undefined || location.lon === undefined) {
                        console.warn("Skipping marker due to invalid coordinates:", location);
                        return;
                    }
                    const gmapUrl = location.googleMapsUrl || (location.lat && location.lon ? `https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lon}` : "");
                    const gmapPopupHtml = gmapUrl ? `
                        <div style="margin-top: 8px; padding-top: 6px; border-top: 1px solid rgba(0,0,0,0.1);">
                            <a href="${gmapUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 5px; background: #e5a89e; color: #1a1a1a; padding: 4px 10px; border-radius: 6px; text-decoration: none; font-size: 0.78rem; font-weight: 600;">
                                <i class="fas fa-location-arrow"></i> นำทางผ่าน Google Maps
                            </a>
                        </div>
                    ` : '';

                    const periodLabel = formatLocationPublishPeriod(location.publishedStartDate, location.publishedEndDate);
                    const periodPopupHtml = periodLabel ? `<div style="margin-top: 4px; color: #b45309; font-size: 0.78rem; font-weight: 600;">📅 ${periodLabel}</div>` : '';
                    const marker = new longdo.Marker({ lon: location.lon, lat: location.lat }, {
                        title: location.name,
                        detail: `<div style="font-family: inherit; font-size: 0.85rem; line-height: 1.4;">${location.address}<br><span style="color: #666; font-size: 0.8rem;">${location.description}</span>${periodPopupHtml}${gmapPopupHtml}</div>`,
                        icon: {
                            html: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="36" height="48"><path fill="#ef4444" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/><circle cx="12" cy="9" r="2.5" fill="#FFFFFF"/></svg>',
                            offset: { x: 18, y: 48 }
                        }
                    });

                    if (map && map.Overlays) {
                        map.Overlays.add(marker);
                        mapMarkers.push({ id: location.id, markerObj: marker, data: location });
                    }
                } catch (markerError) {
                    console.error("Failed to add map marker:", markerError, location);
                }
            });

            // Adjust bounds/zoom to fit the dispensers
            if (dispenserLocations.length > 0) {
                if (dispenserLocations.length === 1) {
                    map.location({ lat: dispenserLocations[0].lat, lon: dispenserLocations[0].lon }, true);
                    map.zoom(14, true);
                } else {
                    const lats = dispenserLocations.map(l => l.lat).filter(l => l !== null);
                    const lons = dispenserLocations.map(l => l.lon).filter(l => l !== null);
                    if (lats.length > 0 && lons.length > 0) {
                        const minLat = Math.min(...lats);
                        const maxLat = Math.max(...lats);
                        const minLon = Math.min(...lons);
                        const maxLon = Math.max(...lons);
                        map.bound({ minLat, minLon, maxLat, maxLon });
                    }
                }
            }
        });
    } catch (mapError) {
        console.error("Failed to initialize Longdo Map:", mapError);
        // Show fallback text inside map container if map fails to initialize
        mapContainer.innerHTML = `
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; padding: 2rem; text-align: center; color: #a6a4a0; background: rgba(255, 255, 255, 0.02);">
                <i class="fas fa-exclamation-triangle" style="font-size: 2.5rem; color: #e5a89e; margin-bottom: 1rem;"></i>
                <p style="margin-bottom: 0.5rem; color: #ffffff; font-weight: 600;">ไม่สามารถโหลดแผนที่แบบโต้ตอบได้ในขณะนี้</p>
                <p style="font-size: 0.85rem; max-width: 320px; line-height: 1.5;">พิกัดและข้อมูลของตู้จ่ายผ้าอนามัยสามารถตรวจสอบได้จากรายการด้านข้าง</p>
            </div>
        `;
    }
}

// 3. Render Vending Locations List Panel
function renderLocationsList() {
    const listContainer = document.getElementById('location-items');
    const activeCountEl = document.getElementById('active-count');
    if (!listContainer) return;

    listContainer.innerHTML = '';

    if (dispenserLocations.length === 0) {
        listContainer.innerHTML = `
            <div class="no-locations-fallback" style="padding: 3rem 1.5rem; text-align: center; color: var(--color-text-muted); font-size: 1.05rem; font-weight: 500; display: flex; flex-direction: column; align-items: center; gap: 1rem;">
                <i class="fas fa-map-marker-slash" style="font-size: 2.2rem; color: var(--color-accent-hover); opacity: 0.85;"></i>
                <span>แบร์ มินิมัม จะให้บริการเร็วๆนี้</span>
            </div>
        `;
    } else {
        dispenserLocations.forEach(loc => {
            const gmapUrl = loc.googleMapsUrl || (loc.lat && loc.lon ? `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lon}` : "");
            const periodLabel = formatLocationPublishPeriod(loc.publishedStartDate, loc.publishedEndDate);
            const itemHTML = `
                <div class="location-item" data-id="${loc.id}" onclick="focusLocation('${loc.id}')">
                    <div class="item-header" style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                        <span class="item-title">${loc.name}</span>
                        ${loc.locationType ? `<span class="location-badge" style="font-size: 0.7rem; background: rgba(239, 68, 68, 0.15); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 4px; padding: 2px 6px; font-weight: 600; text-transform: uppercase;">${loc.locationType}</span>` : ''}
                    </div>
                    <div class="item-description">${loc.address}</div>
                    <div style="font-size: 0.78rem; color: #a6a4a0; margin-top: 0.35rem;">
                        <i class="fas fa-info-circle"></i> ${loc.description}
                    </div>
                    ${periodLabel ? `
                    <div style="font-size: 0.78rem; color: #b45309; font-weight: 600; margin-top: 0.35rem;">
                        <i class="far fa-calendar-alt"></i> ${periodLabel}
                    </div>
                    ` : ''}
                    ${gmapUrl ? `
                    <div class="item-actions" style="margin-top: 0.75rem;">
                        <a href="${gmapUrl}" target="_blank" rel="noopener noreferrer" class="btn-gmap-direct" onclick="event.stopPropagation()">
                            <i class="fas fa-map-marker-alt"></i> เปิดบน Google Maps <i class="fas fa-external-link-alt" style="font-size: 0.68rem; margin-left: 2px; opacity: 0.85;"></i>
                        </a>
                    </div>
                    ` : ''}
                </div>
            `;
            listContainer.insertAdjacentHTML('beforeend', itemHTML);
        });
    }

    if (activeCountEl) {
        activeCountEl.textContent = dispenserLocations.length;
    }
}

// 4. Focus Map & Highlight Selected Location List Item
window.focusLocation = function (id) {
    const matched = mapMarkers.find(m => String(m.id) === String(id));

    // Update active visual state in list item panel (run regardless of map status)
    document.querySelectorAll('.location-item').forEach(item => {
        item.classList.remove('active');
        if (String(item.getAttribute('data-id')) === String(id)) {
            item.classList.add('active');
            item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    });

    if (!matched || !map) return;

    // Center and activate marker on the map safely
    try {
        if (typeof map.location === 'function') {
            map.location({ lon: matched.data.lon, lat: matched.data.lat }, true);
        }
        if (typeof map.zoom === 'function') {
            map.zoom(16, true);
        }
        if (typeof map.ActiveMarker === 'function') {
            map.ActiveMarker(matched.markerObj);
        }
    } catch (err) {
        console.warn("Map focus interaction failed:", err);
    }
};

// 5. Scroll Reveal Effect
function initScrollReveal() {
    const revealElements = document.querySelectorAll('[data-reveal]');

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('revealed');
                // Stop observing once animated in
                observer.unobserve(entry.target);
            }
        });
    }, {
        threshold: 0.15,
        rootMargin: "0px 0px -50px 0px"
    });

    revealElements.forEach(el => {
        observer.observe(el);
    });
}

// 6. Modal Operations
function setupModals() {
    const modals = {
        member: document.getElementById('modal-member'),
        host: document.getElementById('modal-host'),
        partner: document.getElementById('modal-partner'),
        partnerBrand: document.getElementById('modal-partner-brand')
    };

    const triggers = {
        member: document.querySelectorAll('.btn-member-trigger'),
        host: document.querySelectorAll('#btn-host-trigger, #btn-host-trigger-footer'),
        partner: document.querySelectorAll('#btn-partner-trigger, #btn-partner-trigger-footer, .btn-partner-trigger-all')
    };

    const closeButtons = document.querySelectorAll('.modal-close');
    const toast = document.getElementById('toast');

    // Open trigger events
    Object.keys(triggers).forEach(key => {
        triggers[key].forEach(trigger => {
            trigger.addEventListener('click', (e) => {
                e.preventDefault();

                // If Become Member is clicked on Mobile device, redirect to LINE LIFF link immediately
                if (key === 'member' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
                    window.location.href = 'https://lin.ee/9WE7ZkA';
                    return;
                }

                // Otherwise open modal
                if (modals[key]) {
                    modals[key].classList.add('active');
                    document.body.style.overflow = 'hidden'; // Disable page scrolling
                }
            });
        });
    });

    // Close on X button click
    closeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            closeAllModals();
        });
    });

    // Close on clicking modal backdrop
    Object.values(modals).forEach(modal => {
        if (!modal) return;
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeAllModals();
            }
        });
    });

    function closeAllModals() {
        Object.values(modals).forEach(modal => {
            if (!modal) return;
            modal.classList.remove('active');
        });
        document.body.style.overflow = ''; // Restore page scrolling
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeAllModals();
        }
    });

    // Form Submissions to Backend API
    const hostForm = document.getElementById('host-form');
    if (hostForm) {
        hostForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = hostForm.querySelector('button[type="submit"]');
            const originalBtnText = submitBtn ? submitBtn.innerText : 'ส่งข้อมูลเสนอพื้นที่';
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerText = 'กำลังส่งข้อมูล...';
            }

            const payload = {
                form_type: 'host_dispenser',
                name: document.getElementById('host-name')?.value?.trim() || '',
                email: document.getElementById('host-email')?.value?.trim() || '',
                phone: document.getElementById('host-phone')?.value?.trim() || '',
                location_details: document.getElementById('host-location-details')?.value?.trim() || ''
            };

            try {
                const res = await fetch(`${apiUrl}/api/website/inquiries`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                if (!res.ok) throw new Error('Failed to submit form');

                // Trigger toast alert
                if (toast) {
                    toast.classList.add('active');
                    setTimeout(() => {
                        toast.classList.remove('active');
                    }, 4500);
                }

                closeAllModals();
                hostForm.reset();
            } catch (err) {
                console.error('Submission error:', err);
                alert('เกิดข้อผิดพลาดในการส่งข้อมูล กรุณาลองใหม่อีกครั้ง');
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerText = originalBtnText;
                }
            }
        });
    }

    const partnerForm = document.getElementById('partner-form');
    if (partnerForm) {
        partnerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = partnerForm.querySelector('button[type="submit"]');
            const originalBtnText = submitBtn ? submitBtn.innerText : 'ส่งคำขอข้อมูลพาร์ทเนอร์';
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerText = 'กำลังส่งข้อมูล...';
            }

            const payload = {
                form_type: 'partner',
                name: document.getElementById('partner-company')?.value?.trim() || '',
                contact_person: document.getElementById('partner-contact')?.value?.trim() || '',
                phone: document.getElementById('partner-phone')?.value?.trim() || '',
                email: document.getElementById('partner-email')?.value?.trim() || '',
                message: document.getElementById('partner-msg')?.value?.trim() || ''
            };

            try {
                const res = await fetch(`${apiUrl}/api/website/inquiries`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                if (!res.ok) throw new Error('Failed to submit form');

                if (toast) {
                    toast.classList.add('active');
                    setTimeout(() => {
                        toast.classList.remove('active');
                    }, 4500);
                }

                closeAllModals();
                partnerForm.reset();
            } catch (err) {
                console.error('Submission error:', err);
                alert('เกิดข้อผิดพลาดในการส่งข้อมูล กรุณาลองใหม่อีกครั้ง');
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerText = originalBtnText;
                }
            }
        });
    }
}

// 7. General UI / Scrolling Effects
function initGeneralUI() {
    const header = document.querySelector('.header');
    const menuToggle = document.getElementById('menu-toggle');
    const mobileNav = document.getElementById('mobile-nav');
    const mobileNavLinks = document.querySelectorAll('.mobile-nav-link');

    // Sticky nav layout modification on scroll
    window.addEventListener('scroll', () => {
        if (window.scrollY > 50) {
            header.classList.add('scrolled');
        } else {
            header.classList.remove('scrolled');
        }
    });

    // Toggle Mobile Navigation Menu Drawer
    if (menuToggle && mobileNav) {
        menuToggle.addEventListener('click', () => {
            mobileNav.classList.toggle('active');
            menuToggle.classList.toggle('active');

            // Hamburger animation
            const bars = menuToggle.querySelectorAll('.bar');
            if (mobileNav.classList.contains('active')) {
                bars[0].style.transform = 'rotate(45deg) translate(5px, 5px)';
                bars[1].style.opacity = '0';
                bars[2].style.transform = 'rotate(-45deg) translate(6px, -7px)';
            } else {
                bars[0].style.transform = '';
                bars[1].style.opacity = '1';
                bars[2].style.transform = '';
            }
        });

        // Close mobile drawer on link click
        mobileNavLinks.forEach(link => {
            link.addEventListener('click', () => {
                mobileNav.classList.remove('active');
                menuToggle.classList.remove('active');

                const bars = menuToggle.querySelectorAll('.bar');
                bars[0].style.transform = '';
                bars[1].style.opacity = '1';
                bars[2].style.transform = '';
                document.body.style.overflow = '';
            });
        });
    }

    // Smooth Scroll Offset calculation for headers
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            const targetId = this.getAttribute('href');
            if (targetId === '#') return;

            e.preventDefault();
            const targetEl = document.querySelector(targetId);
            if (targetEl) {
                const headerHeight = header.offsetHeight;
                const targetPosition = targetEl.getBoundingClientRect().top + window.pageYOffset - headerHeight;
                window.scrollTo({
                    top: targetPosition,
                    behavior: 'smooth'
                });
            }
        });
    });

    // Toggle Card Flip on click
    const flipCard = document.getElementById('how-it-works-card');
    if (flipCard) {
        flipCard.addEventListener('click', () => {
            flipCard.classList.toggle('flipped');
        });
    }
}

// 8. Highlight Active Navigation Links
function highlightActiveNavLink() {
    const currentPath = window.location.pathname;
    const pageName = currentPath.substring(currentPath.lastIndexOf('/') + 1);

    const navLinks = document.querySelectorAll('.nav-link, .mobile-nav-link');
    navLinks.forEach(link => {
        const href = link.getAttribute('href');
        if (!href) return;

        // Extract target page name from href
        const targetPage = href.split('#')[0];

        // Clean pageName and targetPage to match both extensioned and extensionless URLs
        const cleanPageName = pageName.replace('.html', '') || 'index';
        const cleanTargetPage = targetPage.replace('.html', '').replace('./', '') || 'index';

        let isActive = false;
        if (cleanPageName.toLowerCase() === cleanTargetPage.toLowerCase()) {
            isActive = true;
        } else if (cleanPageName === 'index' && (href.startsWith('#about') || href === '#')) {
            isActive = true;
        }

        if (isActive) {
            link.classList.add('active-nav');
        } else {
            link.classList.remove('active-nav');
        }
    });
}

// 9. Tab Scroll Animation for Become Our Partner section
function initTabScrollAnimation() {
    const tabItems = document.querySelectorAll('.scroll-tab-item');
    const contentCards = document.querySelectorAll('.scroll-content-card');
    const tabList = document.querySelector('.scroll-tabs-list');
    if (tabItems.length === 0 || contentCards.length === 0) return;

    let lastActiveIdx = -1;

    function updateTabScroll() {
        const viewportHeight = window.innerHeight;
        const targetLine = viewportHeight * 0.45; // Focus line at 45% of viewport height
        let activeIdx = 0;
        let minDiff = Infinity;

        // On mobile, the target line is higher to account for sticky tab bar
        const isMobile = window.innerWidth <= 992;
        const activeTargetLine = isMobile ? viewportHeight * 0.55 : targetLine;

        contentCards.forEach((card, idx) => {
            const rect = card.getBoundingClientRect();
            // We measure distance of the card top to our target line
            const diff = Math.abs(rect.top - activeTargetLine);
            if (diff < minDiff) {
                minDiff = diff;
                activeIdx = idx;
            }
        });

        const activeChanged = activeIdx !== lastActiveIdx;
        lastActiveIdx = activeIdx;

        // Update active classes
        contentCards.forEach((card, idx) => {
            if (idx === activeIdx) {
                card.classList.add('active');
                card.classList.add('revealed');
            } else {
                card.classList.remove('active');
                card.classList.remove('revealed');
            }
        });

        tabItems.forEach((tab, idx) => {
            const progressBar = tab.querySelector('.progress-bar');
            
            if (idx === activeIdx) {
                tab.classList.add('active');
                
                // Keep the active title visible as cards move up (vertical on desktop, horizontal on mobile)
                if (activeChanged && tabList) {
                    if (isMobile) {
                        const tabRect = tab.getBoundingClientRect();
                        const listRect = tabList.getBoundingClientRect();
                        const scrollLeftOffset = tab.offsetLeft - (listRect.width / 2) + (tabRect.width / 2);
                        tabList.scrollTo({
                            left: Math.max(0, scrollLeftOffset),
                            behavior: 'smooth'
                        });
                    } else if (tabList.scrollHeight > tabList.clientHeight) {
                        const scrollTopOffset = tab.offsetTop - (tabList.clientHeight / 2) + (tab.offsetHeight / 2);
                        tabList.scrollTo({
                            top: Math.max(0, scrollTopOffset),
                            behavior: 'smooth'
                        });
                    }
                }

                // Calculate progress within this card
                const activeCard = contentCards[activeIdx];
                const cardRect = activeCard.getBoundingClientRect();
                const startPoint = viewportHeight * 0.8;
                const endPoint = viewportHeight * 0.2;
                
                let progress = (startPoint - cardRect.top) / (startPoint - endPoint);
                progress = Math.max(0, Math.min(1, progress));
                
                if (progressBar) {
                    progressBar.style.width = `${progress * 100}%`;
                }
            } else {
                tab.classList.remove('active');
                if (progressBar) {
                    progressBar.style.width = idx < activeIdx ? '100%' : '0%';
                }
            }
        });
    }

    // Tab Clicking smooth scroll
    tabItems.forEach((tab, idx) => {
        tab.addEventListener('click', () => {
            const targetCard = contentCards[idx];
            if (!targetCard) return;

            const isMobile = window.innerWidth <= 992;
            const yOffset = isMobile ? -140 : -100; // Account for headers/sticky elements
            const rect = targetCard.getBoundingClientRect();
            const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
            const targetY = rect.top + scrollTop + yOffset;

            window.scrollTo({
                top: targetY,
                behavior: 'smooth'
            });
        });
    });

    window.addEventListener('scroll', updateTabScroll);
    window.addEventListener('resize', updateTabScroll);
    updateTabScroll();
}

// 10. Impact Counter (Fetch Total Pads Dispensed & Active Locations from Back Office API + Running Digit-Up Animation)
const impactCounterState = {
    totalPads: null,
    totalLocations: null,
    hasTriggeredRoll: false,
    pendingTrigger: false
};

function triggerImpactCounterRoll() {
    const counterEl = document.getElementById('impact-counter');
    const locationsEl = document.getElementById('locations-counter');
    if (!counterEl || impactCounterState.hasTriggeredRoll) return;

    if (impactCounterState.totalPads === null || (locationsEl && impactCounterState.totalLocations === null)) {
        impactCounterState.pendingTrigger = true;
        return;
    }

    impactCounterState.hasTriggeredRoll = true;
    impactCounterState.pendingTrigger = false;
    renderRollingDigits(counterEl, Math.max(0, Math.floor(impactCounterState.totalPads)));
    if (locationsEl) {
        renderRollingDigits(locationsEl, Math.max(0, Math.floor(impactCounterState.totalLocations)));
    }
}

async function initImpactCounter() {
    const counterEl = document.getElementById('impact-counter');
    const locationsEl = document.getElementById('locations-counter');
    if (!counterEl && !locationsEl) return;

    const isStagedHero = Boolean(document.getElementById('hero-panel-impact'));

    const baseUrls = [apiUrl];
    if (apiUrl.includes('localhost') || apiUrl.includes('127.0.0.1')) {
        baseUrls.push('https://bareminimum-production.up.railway.app');
    }

    async function fetchTotalPads() {
        const candidateUrls = [];
        for (const base of baseUrls) {
            candidateUrls.push(`${base}/api/admin/reports/dispensals?summary=true`);
            candidateUrls.push(`${base}/api/website/stats`);
        }

        for (const url of candidateUrls) {
            try {
                const response = await fetch(url);
                if (response.ok) {
                    const data = await response.json();
                    const count = typeof data.totalPads === 'number'
                        ? data.totalPads
                        : data.total_pads_dispensed;
                    if (typeof count === 'number') {
                        return count;
                    }
                }
            } catch (err) {
                console.warn(`Unable to fetch impact stats from ${url}:`, err);
            }
        }
        return 0;
    }

    async function fetchActiveLocationsCount() {
        for (const base of baseUrls) {
            try {
                const response = await fetch(`${base}/api/machines`);
                if (response.ok) {
                    const data = await response.json();
                    if (Array.isArray(data)) {
                        return data.length;
                    }
                }
            } catch (err) {
                console.warn(`Unable to fetch active locations from ${base}/api/machines:`, err);
            }
        }
        return 0;
    }

    const [totalPads, totalLocations] = await Promise.all([
        fetchTotalPads(),
        locationsEl ? fetchActiveLocationsCount() : Promise.resolve(0)
    ]);

    impactCounterState.totalPads = totalPads;
    impactCounterState.totalLocations = totalLocations;

    // On staged hero, wait until Stage 2 enters view (or roll immediately if already revealed / reduced motion)
    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isStagedHero || prefersReducedMotion || impactCounterState.pendingTrigger) {
        triggerImpactCounterRoll();
    }
}

// 10b. Three-Screen Hero -> Live Impact -> Our Mission Scroll Transition
function initHeroStageTransition() {
    const stage = document.getElementById('about');
    const sticky = document.getElementById('home-hero-sticky') || (stage ? stage.querySelector('.home-hero-sticky') : null);
    const introPanel = document.getElementById('hero-panel-intro');
    const impactPanel = document.getElementById('hero-panel-impact');
    const missionPanel = document.getElementById('mission');
    const scrollCue = document.getElementById('hero-scroll-cue');

    if (!stage || !introPanel || !impactPanel) return;

    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
        triggerImpactCounterRoll();
        return;
    }

    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
    const smoothstep = (t) => t * t * (3 - 2 * t);

    let rafId = null;
    let isThreeStage = false;

    function syncStageLayout() {
        if (!missionPanel || !sticky) {
            isThreeStage = false;
            stage.classList.add('is-two-stage');
            return;
        }

        // Use full 3-screen sticky transition on desktop viewports where Mission fits cleanly
        const canFitThreeStage = window.innerWidth > 992 && window.innerHeight >= 640;
        isThreeStage = canFitThreeStage;

        if (canFitThreeStage) {
            stage.classList.remove('is-two-stage');
            missionPanel.classList.remove('is-flow-mission');
            if (missionPanel.parentElement !== sticky) {
                sticky.appendChild(missionPanel);
            }
        } else {
            stage.classList.add('is-two-stage');
            missionPanel.classList.add('is-flow-mission');
            if (missionPanel.parentElement === sticky) {
                stage.insertAdjacentElement('afterend', missionPanel);
            }
        }
    }

    function updateStage() {
        rafId = null;
        const rect = stage.getBoundingClientRect();
        const maxScroll = Math.max(1, stage.offsetHeight - window.innerHeight);
        const scrolled = -rect.top;
        const p = clamp(scrolled / maxScroll, 0, 1);

        if (isThreeStage && missionPanel) {
            // Stage 1 -> Stage 2:
            // Panel 1 (Hero Intro) dissolves upward on p in [0.03, 0.23]
            const t1Out = smoothstep(clamp((p - 0.03) / 0.20, 0, 1));
            introPanel.style.opacity = String(1 - t1Out);
            introPanel.style.transform = `translate3d(0, ${(-42 * t1Out).toFixed(1)}px, 0) scale(${(1 - 0.05 * t1Out).toFixed(4)})`;
            introPanel.style.pointerEvents = t1Out > 0.5 ? 'none' : 'auto';

            if (scrollCue) {
                const cueOpacity = 1 - clamp(p / 0.10, 0, 1);
                scrollCue.style.opacity = String(cueOpacity);
                scrollCue.style.pointerEvents = cueOpacity > 0.1 ? 'auto' : 'none';
            }

            // Panel 2 (Live Impact & CTAs): glides into center on [0.19, 0.40], holds [0.40, 0.52],
            // then dissolves upward with the exact same transition on [0.52, 0.72]
            const t2In = smoothstep(clamp((p - 0.19) / 0.21, 0, 1));
            const t2Out = smoothstep(clamp((p - 0.52) / 0.20, 0, 1));
            const p2Opacity = t2In * (1 - t2Out);
            const p2Y = 44 * (1 - t2In) - 42 * t2Out;
            const p2Scale = 0.96 + 0.04 * t2In - 0.05 * t2Out;

            impactPanel.style.opacity = String(p2Opacity);
            impactPanel.style.transform = `translate3d(0, ${p2Y.toFixed(1)}px, 0) scale(${p2Scale.toFixed(4)})`;
            impactPanel.style.pointerEvents = p2Opacity > 0.35 ? 'auto' : 'none';

            if (t2In > 0.25) {
                triggerImpactCounterRoll();
            }

            // Stage 2 -> Stage 3:
            // Panel 3 (Our Mission & Concept) glides into center with the exact same transition on [0.68, 0.89]
            const t3In = smoothstep(clamp((p - 0.68) / 0.21, 0, 1));
            missionPanel.style.opacity = String(t3In);
            missionPanel.style.transform = `translate3d(0, ${(44 * (1 - t3In)).toFixed(1)}px, 0) scale(${(0.96 + 0.04 * t3In).toFixed(4)})`;
            missionPanel.style.pointerEvents = t3In > 0.35 ? 'auto' : 'none';
            return;
        }

        // Mobile / short-viewport fallback: 2-screen sticky stage (1 -> 2),
        // with matching dissolve-out on 2 and glide-in on Mission (3) without clipping stacked content
        const t1Out = smoothstep(clamp((p - 0.04) / 0.34, 0, 1));
        introPanel.style.opacity = String(1 - t1Out);
        introPanel.style.transform = `translate3d(0, ${(-42 * t1Out).toFixed(1)}px, 0) scale(${(1 - 0.05 * t1Out).toFixed(4)})`;
        introPanel.style.pointerEvents = t1Out > 0.5 ? 'none' : 'auto';

        if (scrollCue) {
            const cueOpacity = 1 - clamp(p / 0.16, 0, 1);
            scrollCue.style.opacity = String(cueOpacity);
            scrollCue.style.pointerEvents = cueOpacity > 0.1 ? 'auto' : 'none';
        }

        const t2In = smoothstep(clamp((p - 0.32) / 0.36, 0, 1));
        const t2Out = smoothstep(clamp((p - 0.80) / 0.20, 0, 1));
        const p2Opacity = t2In * (1 - t2Out);
        const p2Y = 44 * (1 - t2In) - 42 * t2Out;
        const p2Scale = 0.96 + 0.04 * t2In - 0.05 * t2Out;

        impactPanel.style.opacity = String(p2Opacity);
        impactPanel.style.transform = `translate3d(0, ${p2Y.toFixed(1)}px, 0) scale(${p2Scale.toFixed(4)})`;
        impactPanel.style.pointerEvents = p2Opacity > 0.35 ? 'auto' : 'none';

        if (t2In > 0.25) {
            triggerImpactCounterRoll();
        }

        if (missionPanel) {
            const mRect = missionPanel.getBoundingClientRect();
            const vh = window.innerHeight || 1;
            const mProgress = smoothstep(clamp((vh - mRect.top) / (vh * 0.55), 0, 1));
            missionPanel.style.opacity = String(mProgress);
            missionPanel.style.transform = `translate3d(0, ${(44 * (1 - mProgress)).toFixed(1)}px, 0) scale(${(0.96 + 0.04 * mProgress).toFixed(4)})`;
            missionPanel.style.pointerEvents = mProgress > 0.35 ? 'auto' : 'none';
        }
    }

    function requestUpdate() {
        if (rafId === null) {
            rafId = requestAnimationFrame(updateStage);
        }
    }

    if (scrollCue) {
        scrollCue.addEventListener('click', () => {
            const stageTop = stage.getBoundingClientRect().top + window.pageYOffset;
            const maxScroll = Math.max(1, stage.offsetHeight - window.innerHeight);
            const targetFraction = isThreeStage ? 0.46 : 0.72;
            window.scrollTo({
                top: stageTop + maxScroll * targetFraction,
                behavior: 'smooth'
            });
        });
    }

    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', () => {
        syncStageLayout();
        requestUpdate();
    });

    syncStageLayout();
    updateStage();
}

function renderRollingDigits(container, targetNumber) {
    const formatted = targetNumber.toLocaleString('en-US');
    container.innerHTML = '';
    container.setAttribute('aria-label', `${formatted}+`);

    const ribbons = [];
    let digitIdx = 0;

    for (const ch of formatted) {
        if (ch === ',') {
            const sep = document.createElement('span');
            sep.className = 'impact-digit-separator';
            sep.textContent = ',';
            container.appendChild(sep);
            continue;
        }

        const targetDigit = parseInt(ch, 10) || 0;
        const loops = 1 + digitIdx; // Higher place values settle first, ones digit spins more
        const digitsSequence = [];

        for (let l = 0; l < loops; l++) {
            for (let d = 0; d <= 9; d++) {
                digitsSequence.push(d);
            }
        }
        for (let d = 0; d <= targetDigit; d++) {
            digitsSequence.push(d);
        }

        const box = document.createElement('span');
        box.className = 'impact-digit-box';

        const viewport = document.createElement('span');
        viewport.className = 'impact-digit-viewport';

        const ribbon = document.createElement('span');
        ribbon.className = 'impact-digit-ribbon';

        digitsSequence.forEach(num => {
            const digitSpan = document.createElement('span');
            digitSpan.className = 'impact-digit';
            digitSpan.textContent = String(num);
            ribbon.appendChild(digitSpan);
        });

        viewport.appendChild(ribbon);
        box.appendChild(viewport);
        container.appendChild(box);

        ribbons.push({
            el: ribbon,
            totalItems: digitsSequence.length,
            index: digitIdx
        });
        digitIdx++;
    }

    const plusSpan = document.createElement('span');
    plusSpan.className = 'impact-digit-plus';
    plusSpan.textContent = '+';
    container.appendChild(plusSpan);

    // Trigger upward digit roll animation on next paint frame
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            ribbons.forEach(({ el, totalItems, index }) => {
                const duration = 1.6 + index * 0.35;
                const translatePct = ((totalItems - 1) / totalItems) * 100;
                el.style.transition = `transform ${duration}s cubic-bezier(0.16, 1, 0.3, 1)`;
                el.style.transform = `translateY(-${translatePct}%)`;
            });
        });
    });
}

// ========================================================
// 11. Bare Minimum's Partner Marketplace (Rotating Banners & Categorized Brands)
// ========================================================
const partnerMarketplaceState = {
    banners: [],
    categories: [],
    brands: [],
    activeCategory: 'all', // 'all' | category id string | 'uncategorized'
    expanded: false,
    currentBannerIndex: 0,
    bannerTimer: null
};

function getInitialPartnerBrandLimit() {
    const w = window.innerWidth || 1200;
    // Desktop (3 cols): 3 cards (1 full row); Tablet (2 cols): 4 cards (2 full rows); Mobile (1 col): 3 cards
    if (w <= 960 && w > 600) return 4;
    return 3;
}

function resolvePartnerMediaUrl(url) {
    if (!url) return '';
    if (url.startsWith('/')) {
        return `${apiUrl}${url}`;
    }
    return url;
}

function getChannelMeta(type) {
    const key = (type || 'website').toLowerCase();
    const map = {
        website:   { icon: 'fas fa-globe',          defaultLabel: 'Website',        cls: 'type-website' },
        shopee:    { icon: 'fas fa-shopping-bag',   defaultLabel: 'Shopee',         cls: 'type-shopee' },
        lazada:    { icon: 'fas fa-shopping-cart',  defaultLabel: 'Lazada',         cls: 'type-lazada' },
        line:      { icon: 'fab fa-line',           defaultLabel: 'LINE Official',  cls: 'type-line' },
        instagram: { icon: 'fab fa-instagram',      defaultLabel: 'Instagram',      cls: 'type-instagram' },
        tiktok:    { icon: 'fab fa-tiktok',         defaultLabel: 'TikTok',         cls: 'type-tiktok' },
        facebook:  { icon: 'fab fa-facebook-f',     defaultLabel: 'Facebook',       cls: 'type-facebook' },
        other:     { icon: 'fas fa-store',          defaultLabel: 'ช่องทางจำหน่าย',  cls: 'type-other' }
    };
    return map[key] || map.other;
}

async function initPartnerMarketplace() {
    const section = document.getElementById('bm-partners');
    if (!section) return;

    try {
        const res = await fetch(`${apiUrl}/api/website/partners`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        partnerMarketplaceState.banners = Array.isArray(data.banners) ? data.banners : [];
        partnerMarketplaceState.categories = Array.isArray(data.categories) ? data.categories : [];
        partnerMarketplaceState.brands = Array.isArray(data.brands) ? data.brands : [];
    } catch (err) {
        console.warn('Unable to load partner marketplace data from API:', err);
        partnerMarketplaceState.banners = [];
        partnerMarketplaceState.categories = [];
        partnerMarketplaceState.brands = [];
    }

    const offerSection = document.getElementById('what-we-offer');

    // When this page also has Our Services below, hide the partner section if empty.
    // On the standalone Partners page (no #what-we-offer), render a clean empty state instead.
    if (partnerMarketplaceState.brands.length === 0) {
        if (offerSection) {
            section.style.display = 'none';
            offerSection.classList.add('standalone-section');
            return;
        }
        section.style.display = '';
        renderPartnerBanners();
        const bar = document.getElementById('partner-category-bar');
        if (bar) bar.style.display = 'none';
        const container = document.getElementById('partner-brands-container');
        if (container) {
            container.innerHTML = `
                <div class="partner-standalone-empty">
                    <span class="section-badge">Our Partners</span>
                    <h2>พาร์ทเนอร์ของเรา</h2>
                    <p>กำลังอัปเดตแบรนด์พาร์ทเนอร์ของเราเร็วๆ นี้ สนใจร่วมสร้างแคมเปญสื่อโฆษณาเพื่อผู้หญิงกับ Bare Minimum Media?</p>
                    <a href="Advertise-With-Us" class="btn btn-primary">
                        <i class="fas fa-handshake"></i> ดูรายละเอียดการร่วมงานกับเรา
                    </a>
                </div>
            `;
        }
        return;
    }

    section.style.display = '';
    if (offerSection) offerSection.classList.remove('standalone-section');

    renderPartnerBanners();
    renderPartnerCategoryPills();
    renderPartnerBrands();
}

function renderPartnerBanners() {
    const wrapper = document.getElementById('partner-banner-wrapper');
    const carousel = document.getElementById('partner-banner-carousel');
    const prevBtn = document.getElementById('partner-banner-prev');
    const nextBtn = document.getElementById('partner-banner-next');
    const dotsEl = document.getElementById('partner-banner-dots');

    if (!wrapper || !carousel) return;

    if (partnerMarketplaceState.bannerTimer) {
        clearInterval(partnerMarketplaceState.bannerTimer);
        partnerMarketplaceState.bannerTimer = null;
    }

    const banners = partnerMarketplaceState.banners;
    if (!banners.length) {
        wrapper.classList.add('is-hidden');
        return;
    }

    wrapper.classList.remove('is-hidden');
    carousel.innerHTML = '';
    if (dotsEl) dotsEl.innerHTML = '';
    partnerMarketplaceState.currentBannerIndex = 0;

    banners.forEach((banner, idx) => {
        const hasLink = Boolean(banner.link_url && banner.link_url.trim());
        const slideEl = document.createElement(hasLink ? 'a' : 'div');
        slideEl.className = `partner-banner-slide${idx === 0 ? ' active' : ''}`;
        if (hasLink) {
            slideEl.href = banner.link_url;
            slideEl.target = '_blank';
            slideEl.rel = 'noopener noreferrer';
        }

        const img = document.createElement('img');
        img.src = resolvePartnerMediaUrl(banner.image_url);
        img.alt = banner.title || `Bare Minimum Partner Banner ${idx + 1}`;
        img.className = 'partner-banner-slide-img';
        img.loading = idx === 0 ? 'eager' : 'lazy';
        slideEl.appendChild(img);

        const hasText = Boolean((banner.title && banner.title.trim()) || (banner.subtitle && banner.subtitle.trim()));
        if (hasText) {
            const overlay = document.createElement('div');
            overlay.className = 'partner-banner-overlay';

            if (banner.title && banner.title.trim()) {
                const h3 = document.createElement('h3');
                h3.className = 'partner-banner-title';
                h3.textContent = banner.title;
                overlay.appendChild(h3);
            }
            if (banner.subtitle && banner.subtitle.trim()) {
                const p = document.createElement('p');
                p.className = 'partner-banner-subtitle';
                p.textContent = banner.subtitle;
                overlay.appendChild(p);
            }
            if (hasLink) {
                const cta = document.createElement('span');
                cta.className = 'partner-banner-cta-pill';
                cta.innerHTML = 'ดูรายละเอียด <i class="fas fa-arrow-right"></i>';
                overlay.appendChild(cta);
            }
            slideEl.appendChild(overlay);
        }

        carousel.appendChild(slideEl);

        if (dotsEl && banners.length > 1) {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = `partner-banner-dot${idx === 0 ? ' active' : ''}`;
            dot.setAttribute('aria-label', `Banner ${idx + 1}`);
            dot.addEventListener('click', () => {
                goToPartnerBanner(idx);
                restartPartnerBannerAutoplay();
            });
            dotsEl.appendChild(dot);
        }
    });

    if (prevBtn && nextBtn) {
        if (banners.length > 1) {
            prevBtn.style.display = 'flex';
            nextBtn.style.display = 'flex';
            prevBtn.onclick = () => {
                goToPartnerBanner(partnerMarketplaceState.currentBannerIndex - 1);
                restartPartnerBannerAutoplay();
            };
            nextBtn.onclick = () => {
                goToPartnerBanner(partnerMarketplaceState.currentBannerIndex + 1);
                restartPartnerBannerAutoplay();
            };
        } else {
            prevBtn.style.display = 'none';
            nextBtn.style.display = 'none';
        }
    }

    if (banners.length > 1) {
        // Pause rotation on hover
        wrapper.onmouseenter = () => {
            if (partnerMarketplaceState.bannerTimer) {
                clearInterval(partnerMarketplaceState.bannerTimer);
                partnerMarketplaceState.bannerTimer = null;
            }
        };
        wrapper.onmouseleave = () => {
            restartPartnerBannerAutoplay();
        };

        // Touch swipe support for mobile
        let touchStartX = 0;
        wrapper.ontouchstart = (e) => {
            if (e.touches && e.touches.length > 0) {
                touchStartX = e.touches[0].clientX;
            }
        };
        wrapper.ontouchend = (e) => {
            if (!e.changedTouches || e.changedTouches.length === 0) return;
            const deltaX = e.changedTouches[0].clientX - touchStartX;
            if (Math.abs(deltaX) > 40) {
                if (deltaX < 0) {
                    goToPartnerBanner(partnerMarketplaceState.currentBannerIndex + 1);
                } else {
                    goToPartnerBanner(partnerMarketplaceState.currentBannerIndex - 1);
                }
                restartPartnerBannerAutoplay();
            }
        };

        restartPartnerBannerAutoplay();
    }
}

function goToPartnerBanner(targetIndex) {
    const banners = partnerMarketplaceState.banners;
    if (banners.length <= 1) return;

    const total = banners.length;
    const nextIdx = ((targetIndex % total) + total) % total;
    partnerMarketplaceState.currentBannerIndex = nextIdx;

    const slides = document.querySelectorAll('#partner-banner-carousel .partner-banner-slide');
    const dots = document.querySelectorAll('#partner-banner-dots .partner-banner-dot');

    slides.forEach((slide, i) => {
        slide.classList.toggle('active', i === nextIdx);
    });
    dots.forEach((dot, i) => {
        dot.classList.toggle('active', i === nextIdx);
    });
}

function restartPartnerBannerAutoplay() {
    if (partnerMarketplaceState.bannerTimer) {
        clearInterval(partnerMarketplaceState.bannerTimer);
        partnerMarketplaceState.bannerTimer = null;
    }
    if (partnerMarketplaceState.banners.length <= 1) return;

    partnerMarketplaceState.bannerTimer = setInterval(() => {
        goToPartnerBanner(partnerMarketplaceState.currentBannerIndex + 1);
    }, 4500);
}

function getPartnerCategoryGroups() {
    const { categories, brands } = partnerMarketplaceState;
    const groups = [];

    // Include every active category created in Backoffice so tabs always reflect all categories
    categories.forEach(cat => {
        const catBrands = brands.filter(b => b.category_id === cat.id);
        groups.push({
            key: String(cat.id),
            name: cat.name,
            description: cat.description || '',
            brands: catBrands
        });
    });

    const knownCatIds = new Set(categories.map(c => c.id));
    const uncategorized = brands.filter(b => !b.category_id || !knownCatIds.has(b.category_id));
    if (uncategorized.length > 0) {
        groups.push({
            key: 'uncategorized',
            name: 'Other',
            description: '',
            brands: uncategorized
        });
    }

    return groups;
}

function renderPartnerCategoryPills() {
    const bar = document.getElementById('partner-category-bar');
    const pillsEl = document.getElementById('partner-category-pills');
    if (!bar || !pillsEl) return;

    const groups = getPartnerCategoryGroups();
    if (partnerMarketplaceState.brands.length === 0) {
        bar.style.display = 'none';
        return;
    }

    bar.style.display = 'block';
    pillsEl.innerHTML = '';

    const totalBrands = partnerMarketplaceState.brands.length;
    const tabItems = [
        { key: 'all', name: 'All Brands', count: totalBrands },
        ...groups.map(g => ({ key: g.key, name: g.name, count: g.brands.length }))
    ];

    tabItems.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `partner-category-pill${partnerMarketplaceState.activeCategory === item.key ? ' active' : ''}`;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', partnerMarketplaceState.activeCategory === item.key ? 'true' : 'false');

        const labelSpan = document.createElement('span');
        labelSpan.textContent = item.name;
        btn.appendChild(labelSpan);

        const countSpan = document.createElement('span');
        countSpan.className = 'partner-pill-count';
        countSpan.textContent = String(item.count);
        btn.appendChild(countSpan);

        btn.addEventListener('click', () => {
            partnerMarketplaceState.activeCategory = item.key;
            partnerMarketplaceState.expanded = false;
            renderPartnerCategoryPills();
            renderPartnerBrands();
        });

        pillsEl.appendChild(btn);
    });
}

function renderPartnerBrands() {
    const container = document.getElementById('partner-brands-container');
    if (!container) return;

    const groups = getPartnerCategoryGroups();
    container.innerHTML = '';

    if (partnerMarketplaceState.brands.length === 0) {
        const section = document.getElementById('bm-partners');
        const offerSection = document.getElementById('what-we-offer');
        if (section) section.style.display = 'none';
        if (offerSection) offerSection.classList.add('standalone-section');
        return;
    }

    const activeKey = partnerMarketplaceState.activeCategory;
    const isAllTab = activeKey === 'all';
    const activeGroup = isAllTab ? null : groups.find(g => g.key === activeKey);
    const displayBrands = isAllTab
        ? partnerMarketplaceState.brands
        : (activeGroup ? activeGroup.brands : []);

    if (activeGroup && activeGroup.description) {
        const desc = document.createElement('p');
        desc.className = 'partner-tab-description';
        desc.textContent = activeGroup.description;
        container.appendChild(desc);
    }

    if (displayBrands.length === 0) {
        const emptyTab = document.createElement('div');
        emptyTab.className = 'partner-tab-empty';
        emptyTab.textContent = 'ยังไม่มีแบรนด์ในหมวดหมู่นี้';
        container.appendChild(emptyTab);
        return;
    }

    const initialLimit = getInitialPartnerBrandLimit();
    const hasMore = displayBrands.length > initialLimit;
    const visibleBrands = (hasMore && !partnerMarketplaceState.expanded)
        ? displayBrands.slice(0, initialLimit)
        : displayBrands;

    const grid = document.createElement('div');
    grid.className = 'partner-brands-grid';

    visibleBrands.forEach(brand => {
        const channels = Array.isArray(brand.channels)
            ? brand.channels.filter(ch => ch && ch.url && ch.url.trim())
            : [];
        const brandCategoryName = brand.category_name || (activeGroup ? activeGroup.name : '');

        let cardEl;
        if (channels.length === 1) {
            cardEl = document.createElement('a');
            cardEl.href = channels[0].url;
            cardEl.target = '_blank';
            cardEl.rel = 'noopener noreferrer';
            cardEl.className = 'partner-brand-card';
            cardEl.setAttribute('aria-label', `${brand.name} - ${channels[0].label || 'Website'}`);
        } else if (channels.length > 1) {
            cardEl = document.createElement('button');
            cardEl.type = 'button';
            cardEl.className = 'partner-brand-card';
            cardEl.setAttribute('aria-label', `${brand.name} - เลือกช่องทางการจำหน่าย (${channels.length} ช่องทาง)`);
            cardEl.addEventListener('click', () => openPartnerBrandModal(brand, brandCategoryName));
        } else {
            cardEl = document.createElement('div');
            cardEl.className = 'partner-brand-card is-static';
        }

        if (channels.length > 1) {
            const badge = document.createElement('span');
            badge.className = 'partner-brand-channel-badge';
            badge.innerHTML = `<i class="fas fa-store"></i> ${channels.length} ช่องทาง`;
            cardEl.appendChild(badge);
        }

        const logoBox = document.createElement('div');
        logoBox.className = 'partner-brand-logo-box';

        const logoImg = document.createElement('img');
        logoImg.src = resolvePartnerMediaUrl(brand.logo_url);
        logoImg.alt = brand.name;
        logoImg.className = 'partner-brand-logo-img';
        logoImg.loading = 'lazy';
        logoBox.appendChild(logoImg);
        cardEl.appendChild(logoBox);

        const footer = document.createElement('div');
        footer.className = 'partner-brand-footer';

        if (isAllTab && brandCategoryName) {
            const catTag = document.createElement('span');
            catTag.className = 'partner-brand-cat-label';
            catTag.textContent = brandCategoryName;
            footer.appendChild(catTag);
        }

        const nameSpan = document.createElement('div');
        nameSpan.className = 'partner-brand-name';
        nameSpan.textContent = brand.name;
        nameSpan.title = brand.name;
        footer.appendChild(nameSpan);

        if (brand.tagline && brand.tagline.trim()) {
            const tagEl = document.createElement('p');
            tagEl.className = 'partner-brand-tagline';
            tagEl.textContent = brand.tagline.trim();
            footer.appendChild(tagEl);
        }

        if (channels.length > 0) {
            const visitBtn = document.createElement('span');
            visitBtn.className = 'partner-visit-btn';
            visitBtn.innerHTML = channels.length === 1
                ? 'Visit Brand <i class="fas fa-arrow-up-right-from-square"></i>'
                : 'Visit Brand <i class="fas fa-chevron-right"></i>';
            footer.appendChild(visitBtn);
        }

        cardEl.appendChild(footer);
        grid.appendChild(cardEl);
    });

    container.appendChild(grid);

    if (hasMore) {
        const remainingCount = displayBrands.length - initialLimit;
        const moreWrap = document.createElement('div');
        moreWrap.className = 'partner-see-more-wrap';

        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'partner-see-more-btn';
        if (partnerMarketplaceState.expanded) {
            moreBtn.innerHTML = 'Show Less <i class="fas fa-chevron-up"></i>';
        } else {
            moreBtn.innerHTML = `See More <span class="partner-see-more-count">+${remainingCount}</span> <i class="fas fa-chevron-down"></i>`;
        }

        moreBtn.addEventListener('click', () => {
            partnerMarketplaceState.expanded = !partnerMarketplaceState.expanded;
            renderPartnerBrands();
        });

        moreWrap.appendChild(moreBtn);
        container.appendChild(moreWrap);
    }
}

function openPartnerBrandModal(brand, categoryName) {
    const modal = document.getElementById('modal-partner-brand');
    const logoEl = document.getElementById('partner-brand-modal-logo');
    const catEl = document.getElementById('partner-brand-modal-cat');
    const nameEl = document.getElementById('partner-brand-modal-name');
    const taglineEl = document.getElementById('partner-brand-modal-tagline');
    const listEl = document.getElementById('partner-brand-channels-list');

    if (!modal || !listEl) return;

    if (logoEl) {
        logoEl.src = resolvePartnerMediaUrl(brand.logo_url);
        logoEl.alt = brand.name;
    }
    if (catEl) {
        const displayCat = brand.category_name || categoryName || '';
        if (displayCat) {
            catEl.textContent = displayCat;
            catEl.style.display = 'inline-block';
        } else {
            catEl.style.display = 'none';
        }
    }
    if (nameEl) {
        nameEl.textContent = brand.name;
    }
    if (taglineEl) {
        if (brand.tagline && brand.tagline.trim()) {
            taglineEl.textContent = brand.tagline;
            taglineEl.style.display = 'block';
        } else {
            taglineEl.style.display = 'none';
        }
    }

    listEl.innerHTML = '';
    const channels = Array.isArray(brand.channels) ? brand.channels : [];
    channels.forEach(ch => {
        if (!ch || !ch.url) return;
        const meta = getChannelMeta(ch.type);

        const a = document.createElement('a');
        a.href = ch.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'partner-channel-link';

        const left = document.createElement('div');
        left.className = 'partner-channel-left';

        const iconBox = document.createElement('span');
        iconBox.className = `partner-channel-icon ${meta.cls}`;
        iconBox.innerHTML = `<i class="${meta.icon}"></i>`;
        left.appendChild(iconBox);

        const label = document.createElement('span');
        label.className = 'partner-channel-label';
        label.textContent = (ch.label && ch.label.trim()) ? ch.label : meta.defaultLabel;
        left.appendChild(label);

        const arrow = document.createElement('span');
        arrow.className = 'partner-channel-arrow';
        arrow.innerHTML = '<i class="fas fa-external-link-alt"></i>';

        a.appendChild(left);
        a.appendChild(arrow);
        listEl.appendChild(a);
    });

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

// 12. Continuous SVG Arrow Connectors for Wrapping How-It-Works Steps (with Self-Drawing Reveal)
function initHowItWorksConnectors() {
    const track = document.getElementById('home-steps-track');
    const svg = document.getElementById('home-steps-connectors');
    if (!track || !svg) return;

    const svgNS = 'http://www.w3.org/2000/svg';
    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let hasAnimatedOnce = false;

    function drawConnectors(animateDraw = false) {
        const cards = Array.from(track.querySelectorAll('.home-step-card'));
        if (cards.length < 2) return;

        // Use offsetWidth / offsetHeight / offsetLeft / offsetTop so coordinates are immune to reveal transforms
        const trackW = track.offsetWidth;
        const trackH = track.offsetHeight;
        if (trackW === 0 || trackH === 0) return;

        svg.setAttribute('viewBox', `0 0 ${trackW} ${trackH}`);
        svg.setAttribute('width', String(trackW));
        svg.setAttribute('height', String(trackH));
        svg.innerHTML = '';

        // Define arrowhead marker
        const defs = document.createElementNS(svgNS, 'defs');
        const marker = document.createElementNS(svgNS, 'marker');
        marker.setAttribute('id', 'home-step-arrowhead');
        marker.setAttribute('markerWidth', '9');
        marker.setAttribute('markerHeight', '9');
        marker.setAttribute('refX', '7.5');
        marker.setAttribute('refY', '4.5');
        marker.setAttribute('orient', 'auto');
        marker.setAttribute('markerUnits', 'userSpaceOnUse');

        const arrowPoly = document.createElementNS(svgNS, 'polygon');
        arrowPoly.setAttribute('points', '0,1 8.5,4.5 0,8 2,4.5');
        arrowPoly.setAttribute('fill', '#D48C7F');
        marker.appendChild(arrowPoly);
        defs.appendChild(marker);
        svg.appendChild(defs);

        const boxes = cards.map(card => ({
            left: card.offsetLeft,
            right: card.offsetLeft + card.offsetWidth,
            top: card.offsetTop,
            bottom: card.offsetTop + card.offsetHeight,
            cx: card.offsetLeft + card.offsetWidth / 2,
            cy: card.offsetTop + card.offsetHeight / 2
        }));

        const isRevealed = track.classList.contains('revealed') || prefersReducedMotion;
        const shouldAnimate = animateDraw && !prefersReducedMotion && !hasAnimatedOnce;
        const drawnPaths = [];

        for (let i = 0; i < boxes.length - 1; i++) {
            const curr = boxes[i];
            const next = boxes[i + 1];
            const sameRow = Math.abs(curr.top - next.top) < 20;

            let d = '';
            let startX = 0;
            let startY = 0;

            if (sameRow) {
                startX = curr.right + 3;
                startY = (curr.cy + next.cy) / 2;
                const endX = next.left - 5;
                if (endX <= startX + 2) continue;
                d = `M ${startX} ${startY} L ${endX} ${startY}`;
            } else {
                startX = curr.cx;
                startY = curr.bottom + 3;
                const endX = next.cx;
                const endY = next.top - 5;
                const midY = (startY + endY) / 2;

                if (Math.abs(endX - startX) < 4) {
                    d = `M ${startX} ${startY} L ${endX} ${endY}`;
                } else {
                    const dir = endX > startX ? 1 : -1;
                    const maxR = Math.min(12, Math.abs(endX - startX) / 2, Math.max(2, (endY - startY) / 2 - 2));
                    d = [
                        `M ${startX} ${startY}`,
                        `L ${startX} ${midY - maxR}`,
                        `Q ${startX} ${midY} ${startX + dir * maxR} ${midY}`,
                        `L ${endX - dir * maxR} ${midY}`,
                        `Q ${endX} ${midY} ${endX} ${midY + maxR}`,
                        `L ${endX} ${endY}`
                    ].join(' ');
                }
            }

            const dot = document.createElementNS(svgNS, 'circle');
            dot.setAttribute('cx', String(startX));
            dot.setAttribute('cy', String(startY));
            dot.setAttribute('r', '2.5');
            dot.setAttribute('fill', '#D48C7F');

            const path = document.createElementNS(svgNS, 'path');
            path.setAttribute('d', d);
            path.setAttribute('fill', 'none');
            path.setAttribute('stroke', '#D48C7F');
            path.setAttribute('stroke-width', '2');
            path.setAttribute('stroke-linecap', 'round');
            path.setAttribute('stroke-linejoin', 'round');
            path.setAttribute('marker-end', 'url(#home-step-arrowhead)');

            svg.appendChild(dot);
            svg.appendChild(path);

            if (!isRevealed) {
                const len = path.getTotalLength();
                path.style.strokeDasharray = `${len}`;
                path.style.strokeDashoffset = `${len}`;
                path.style.opacity = '0';
                dot.style.opacity = '0';
            } else if (shouldAnimate) {
                const len = path.getTotalLength();
                path.style.strokeDasharray = `${len}`;
                path.style.strokeDashoffset = `${len}`;
                path.style.opacity = '0';
                dot.style.opacity = '0';
                drawnPaths.push({ path, dot, delay: 180 + i * 115 });
            }
        }

        if (shouldAnimate && drawnPaths.length > 0) {
            hasAnimatedOnce = true;
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    drawnPaths.forEach(({ path, dot, delay }) => {
                        dot.style.transition = `opacity 0.3s ease ${delay}ms`;
                        dot.style.opacity = '1';
                        path.style.transition = `stroke-dashoffset 0.55s cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms, opacity 0.25s ease ${delay}ms`;
                        path.style.strokeDashoffset = '0';
                        path.style.opacity = '1';
                    });
                });
            });
        }
    }

    drawConnectors(false);
    requestAnimationFrame(() => drawConnectors(false));

    // Watch for .revealed class from initScrollReveal to fire the self-drawing animation
    const mo = new MutationObserver(() => {
        if (track.classList.contains('revealed') && !hasAnimatedOnce) {
            drawConnectors(true);
            mo.disconnect();
        }
    });
    mo.observe(track, { attributes: true, attributeFilter: ['class'] });

    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => drawConnectors(false));
    }

    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => requestAnimationFrame(() => drawConnectors(false)));
        ro.observe(track);
    }
    window.addEventListener('resize', () => requestAnimationFrame(() => drawConnectors(false)));
}

// 13. Scroll-Driven 3D Depth Scaling for Win-Win Ecosystem Sticky Stack
function initEcosystemStackDepth() {
    const items = Array.from(document.querySelectorAll('.ecosystem-sticky-item'));
    if (items.length < 2) return;

    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const baseRotations = [-0.8, 0.7, -0.45];
    const cards = items.map(item => item.querySelector('.ecosystem-card'));
    let rafId = null;

    function updateDepth() {
        rafId = null;
        const rects = items.map(item => item.getBoundingClientRect());

        for (let i = 0; i < items.length; i++) {
            const card = cards[i];
            if (!card) continue;

            let depth = 0;
            for (let j = i + 1; j < items.length; j++) {
                const dist = rects[j].top - rects[i].top;
                const cardH = Math.max(180, rects[i].height);
                // Smoothly ramps 0 -> 1 as card j glides up onto card i
                const overlap = Math.max(0, Math.min(1, 1 - (dist - 16) / cardH));
                depth += overlap;
            }

            const scale = 1 - depth * 0.038;
            const brightness = 1 - depth * 0.045;
            const rot = baseRotations[i] || 0;

            card.style.transform = `rotate(${rot}deg) scale(${scale.toFixed(4)})`;
            card.style.filter = depth > 0.01 ? `brightness(${brightness.toFixed(3)})` : '';
        }
    }

    function onScroll() {
        if (rafId === null) {
            rafId = requestAnimationFrame(updateDepth);
        }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    updateDepth();
}

// 13b. In the Press — Static Data List & Featured Horizontal Carousel
// Add new press pieces to this array to automatically add slides to the homepage carousel.
const PRESS_ARTICLES = [
    {
        outlet: 'Soiciety',
        badge: 'Soiciety',
        date: 'Dec 10, 2026',
        title: 'A Chulalongkorn student bets ads can fund free sanitary pads',
        excerpt: 'Student-founded Bare Minimum Media has given out more than 1,600 pads. Now it has to make the ad math work',
        author: 'Chatwan Mongkol',
        authorAvatar: 'assets/press-author-chatwan.png',
        url: 'https://www.soiciety.com/p/a-bangkok-student-bets-ads-can-fund-free-sanitary-pads',
        image: 'assets/press-soiciety.jpg'
    },
    {
        outlet: 'Connect The Dots',
        badge: 'Connect The Dots',
        date: 'มา GET MARKET',
        title: 'ค่าใช้จ่ายวันนั้นของเดือนจะหายไป ด้วยแบรนด์ฝีมือนักศึกษาไทย Bare Minimum',
        excerpt: 'นักศึกษาไทยวัย 20 ปี กับไอเดียแก้ปัญหาค่าใช้จ่ายประจำเดือนด้วยตู้จ่ายผ้าอนามัยฟรีที่ขับเคลื่อนด้วยสื่อโฆษณา',
        author: 'Connect The Dots',
        authorAvatar: '',
        url: 'https://www.facebook.com/th.connectthedots/videos/%E0%B8%84%E0%B9%88%E0%B8%B2%E0%B9%83%E0%B8%8A%E0%B9%89%E0%B8%88%E0%B9%88%E0%B8%B2%E0%B8%A2%E0%B8%A7%E0%B8%B1%E0%B8%99%E0%B8%99%E0%B8%B1%E0%B9%89%E0%B8%99%E0%B8%82%E0%B8%AD%E0%B8%87%E0%B9%80%E0%B8%94%E0%B8%B7%E0%B8%AD%E0%B8%99%E0%B8%88%E0%B8%B0%E0%B8%AB%E0%B8%B2%E0%B8%A2%E0%B9%84%E0%B8%9B-%E0%B8%94%E0%B9%89%E0%B8%A7%E0%B8%A2%E0%B9%81%E0%B8%9A%E0%B8%A3%E0%B8%99%E0%B8%94%E0%B9%8C%E0%B8%9D%E0%B8%B5%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%99%E0%B8%B1%E0%B8%81%E0%B8%A8%E0%B8%B6%E0%B8%81%E0%B8%A9%E0%B8%B2%E0%B9%84%E0%B8%97%E0%B8%A2-bare-minimum-%E0%B8%A1%E0%B8%B2-get/1728086435149722/',
        image: 'assets/press-connectthedots.jpg',
        imageFit: 'contain',
        imageBg: '#faf8f6'
    },
    {
        outlet: 'MIRROR Thailand',
        badge: 'MIRROR Thailand',
        date: 'Dec 25, 2026',
        title: 'ตู้กดผ้าอนามัยฟรีจาก ‘Bare Minimum Media’ สตาร์ทอัพของสาวไทยวัย 20 ที่เปิดให้แบรนด์ซื้อโฆษณาเพื่อมอบผ้าอนามัยฟรี',
        excerpt: '‘Bare Minimum Media’ สร้าง ‘ตู้กดผ้าอนามัยฟรี’ ไปวางตามห้องน้ำสาธารณะ จากแพสชันของผู้ก่อตั้งอย่าง ข้าวปั้น-ปัญญวีร์ พงษ์ดนตรี ที่มองว่า “ผ้าอนามัยฟรี ควรเป็นสวัสดิการพื้นฐานที่ผู้หญิงทุกคนควรได้รับแบบไม่มีข้อแม้”',
        author: 'Patchsita Paibulsiri',
        authorAvatar: 'assets/press-author-patchsita.jpg',
        url: 'https://mirrorthailand.com/movinon/movement/103536',
        image: 'assets/press-mirrorthailand.jpg',
        imageFit: 'contain',
        imageBg: '#e8c2d0'
    }
];

function initPressShelf() {
    const track = document.getElementById('press-shelf-track');
    const frame = document.getElementById('press-carousel-frame');
    const section = document.getElementById('press');
    if (!track || !section) return;

    const prevBtn = document.getElementById('press-nav-prev');
    const nextBtn = document.getElementById('press-nav-next');
    const dotsContainer = document.getElementById('press-carousel-dots');

    const articles = Array.isArray(PRESS_ARTICLES)
        ? PRESS_ARTICLES.filter(item => item && item.url && item.title)
        : [];

    if (articles.length === 0) {
        section.style.display = 'none';
        return;
    }

    const isSingle = articles.length === 1;
    if (frame) frame.classList.toggle('is-single', isSingle);

    function getDisplayDomain(rawUrl) {
        try {
            return new URL(rawUrl).hostname.replace(/^www\./, '');
        } catch (_) {
            return '';
        }
    }

    function getInitials(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return 'P';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    function createMastheadEl(item, domain) {
        const masthead = document.createElement('div');
        masthead.className = 'press-slide-masthead';

        const name = document.createElement('span');
        name.className = 'press-masthead-name';
        name.textContent = item.outlet || domain || 'Press';
        masthead.appendChild(name);

        if (domain) {
            const domEl = document.createElement('span');
            domEl.className = 'press-masthead-domain';
            domEl.textContent = domain;
            masthead.appendChild(domEl);
        }

        const rule = document.createElement('span');
        rule.className = 'press-masthead-rule';
        rule.setAttribute('aria-hidden', 'true');
        masthead.appendChild(rule);

        return masthead;
    }

    function createAvatarFallback(name) {
        const fallback = document.createElement('span');
        fallback.className = 'press-author-avatar-fallback';
        fallback.setAttribute('aria-hidden', 'true');
        fallback.textContent = getInitials(name);
        return fallback;
    }

    track.innerHTML = '';

    articles.forEach(item => {
        const domain = getDisplayDomain(item.url);

        const slide = document.createElement('a');
        slide.className = 'press-slide';
        slide.href = item.url;
        slide.target = '_blank';
        slide.rel = 'noopener noreferrer';

        // Left half: edge-to-edge photo (or masthead fallback) + top-left pill badge
        const media = document.createElement('div');
        media.className = 'press-slide-media';

        const badgeLabel = (item.badge || item.outlet || domain || '').trim();
        if (badgeLabel) {
            const badge = document.createElement('span');
            badge.className = 'press-slide-badge';
            badge.textContent = badgeLabel;
            media.appendChild(badge);
        }

        const imageSrc = (item.image || '').trim();
        if (imageSrc) {
            if (item.imageBg) {
                media.style.background = item.imageBg;
            }
            const img = document.createElement('img');
            img.className = 'press-slide-img';
            img.src = imageSrc;
            img.alt = `${item.outlet || 'Press'} — ${item.title}`;
            img.loading = 'lazy';
            if (item.imageFit) {
                img.style.objectFit = item.imageFit;
            }
            img.addEventListener('error', () => {
                img.remove();
                media.appendChild(createMastheadEl(item, domain));
            }, { once: true });
            media.appendChild(img);
        } else {
            media.appendChild(createMastheadEl(item, domain));
        }

        // Right half: date, bold headline, subtitle, author byline
        const body = document.createElement('div');
        body.className = 'press-slide-body';

        if (item.date) {
            const dateEl = document.createElement('div');
            dateEl.className = 'press-slide-date';
            dateEl.textContent = item.date;
            body.appendChild(dateEl);
        }

        const titleEl = document.createElement('h3');
        titleEl.className = 'press-slide-title';
        titleEl.textContent = item.title;
        body.appendChild(titleEl);

        if (item.excerpt) {
            const excerptEl = document.createElement('p');
            excerptEl.className = 'press-slide-excerpt';
            excerptEl.textContent = item.excerpt;
            body.appendChild(excerptEl);
        }

        const authorName = (item.author || item.outlet || domain || '').trim();
        if (authorName) {
            const authorRow = document.createElement('div');
            authorRow.className = 'press-slide-author';

            const avatarSrc = (item.authorAvatar || '').trim();
            if (avatarSrc) {
                const avatar = document.createElement('img');
                avatar.className = 'press-author-avatar';
                avatar.src = avatarSrc;
                avatar.alt = authorName;
                avatar.loading = 'lazy';
                avatar.addEventListener('error', () => {
                    avatar.replaceWith(createAvatarFallback(authorName));
                }, { once: true });
                authorRow.appendChild(avatar);
            } else {
                authorRow.appendChild(createAvatarFallback(authorName));
            }

            const authorText = document.createElement('span');
            authorText.textContent = authorName;
            authorRow.appendChild(authorText);

            body.appendChild(authorRow);
        }

        slide.appendChild(media);
        slide.appendChild(body);
        track.appendChild(slide);
    });

    // Slide dots (shown when there are 2+ articles)
    const dotButtons = [];
    if (dotsContainer) {
        dotsContainer.innerHTML = '';
        dotsContainer.hidden = isSingle;
        if (!isSingle) {
            articles.forEach((item, idx) => {
                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = 'press-carousel-dot' + (idx === 0 ? ' is-active' : '');
                dot.setAttribute('aria-label', `บทความที่ ${idx + 1}: ${item.title}`);
                dot.addEventListener('click', () => goToSlide(idx));
                dotsContainer.appendChild(dot);
                dotButtons.push(dot);
            });
        }
    }

    function getCurrentIndex() {
        const width = track.clientWidth || 1;
        return Math.max(0, Math.min(articles.length - 1, Math.round(track.scrollLeft / width)));
    }

    function goToSlide(index) {
        const total = articles.length;
        const wrapped = ((index % total) + total) % total;
        track.scrollTo({ left: wrapped * track.clientWidth, behavior: 'smooth' });
    }

    function updateControls() {
        const currentIndex = getCurrentIndex();
        if (prevBtn) prevBtn.disabled = isSingle;
        if (nextBtn) nextBtn.disabled = isSingle;
        dotButtons.forEach((dot, idx) => {
            dot.classList.toggle('is-active', idx === currentIndex);
            dot.setAttribute('aria-current', idx === currentIndex ? 'true' : 'false');
        });
    }

    // Auto-swap every 5 seconds when there are 2+ press pieces
    let autoPlayTimer = null;
    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function stopAutoPlay() {
        if (autoPlayTimer) {
            clearInterval(autoPlayTimer);
            autoPlayTimer = null;
        }
    }

    function startAutoPlay() {
        if (isSingle || prefersReducedMotion) return;
        stopAutoPlay();
        autoPlayTimer = setInterval(() => {
            if (document.hidden) return;
            goToSlide(getCurrentIndex() + 1);
        }, 5000);
    }

    function resetAutoPlay() {
        if (isSingle || prefersReducedMotion) return;
        startAutoPlay();
    }

    if (prevBtn) {
        prevBtn.addEventListener('click', () => {
            goToSlide(getCurrentIndex() - 1);
            resetAutoPlay();
        });
    }
    if (nextBtn) {
        nextBtn.addEventListener('click', () => {
            goToSlide(getCurrentIndex() + 1);
            resetAutoPlay();
        });
    }

    dotButtons.forEach(dot => {
        dot.addEventListener('click', resetAutoPlay);
    });

    if (frame && !isSingle) {
        frame.addEventListener('mouseenter', stopAutoPlay);
        frame.addEventListener('mouseleave', startAutoPlay);
        frame.addEventListener('focusin', stopAutoPlay);
        frame.addEventListener('focusout', startAutoPlay);
        frame.addEventListener('touchstart', stopAutoPlay, { passive: true });
        frame.addEventListener('touchend', startAutoPlay, { passive: true });
    }

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            stopAutoPlay();
        } else {
            startAutoPlay();
        }
    });

    track.addEventListener('scroll', updateControls, { passive: true });
    window.addEventListener('resize', updateControls);
    requestAnimationFrame(() => {
        updateControls();
        startAutoPlay();
    });
}

// 13c. Community Voices — Static Online Comments & 2-Row Opposite Marquee
// For privacy, usernames are automatically masked to "<initial>XXX".
const ONLINE_COMMENTS = [
    {
        initial: 'ฟ',
        platform: 'TikTok',
        sourceLabel: 'ความคิดเห็นบน TikTok',
        text: 'ไปใช้มาแล้วค่ะ ดีมากกกก เดินสยามอยู่เป็นเมนกระทันหันไม่ต้องหาซื้อผ้าอนามัยยกแพคเกือบร้อย',
        tone: 'rose'
    },
    {
        initial: 'P',
        platform: 'TikTok',
        sourceLabel: 'ความคิดเห็นบน TikTok',
        text: 'เค้าไปใช้แล้ว ดีมากๆค่ะ จริงๆมศว บางตึกมีเก๊ะชั้นเล็กๆไว้ใส่ผ้าอนามัยฟรี แต่ก็ไม่มีใครมาเติมนานแล้ว ตู้นี้ตอบโจทย์สำหรับคนที่มากะทันหันมาก 🥰🥰',
        tone: 'charcoal'
    },
    {
        initial: 'M',
        platform: 'TikTok',
        sourceLabel: 'ความคิดเห็นบน TikTok',
        text: 'ช่วยชีวิตสาวๆมากค่ะ ทำต่อไปนะคะ 🥺',
        tone: 'sand'
    },
    {
        initial: 'P',
        platform: 'TikTok',
        sourceLabel: 'ความคิดเห็นบน TikTok',
        text: 'หนูอยู่มศวประสานมิตรนะคะ ผ่านมาเจอก็เอ่ หน้าตาตู้คุ้นๆ สรุปมาเปิดที่มศวประสานมิตร ที่แรกเลยด้วยก้อึ้งไปอีก แต่วันนั้นจำได้ดีเลยค่ะ สิ่งที่หนูเห็นคือ พี่ผู้หญิงหน้าตู้ 2-3 คน มีพี่ผู้หญิงคนนึง ยืนกดแล้วเหมือนแบบพอได้ผ้าอนามัยมา เขารู้สึกว้าวกันมากๆ หันมาเห้ย สุดยอดกัน ท่าทางดีใจมากๆ น่าเอ็นดูมากเลยค่ะ5615555 ขอบคุณมากๆจริงๆนะคะ 🙌🏻',
        tone: 'blush'
    },
    {
        initial: '珍',
        platform: 'TikTok',
        sourceLabel: 'ความคิดเห็นบน TikTok',
        text: 'สนับสนุนไอเดียนี้มากๆ บางคนไม่มีเงินซื้อผ้าอนามัยจริงๆนะ มันเป็นภาษีผู้หญิงที่ต้องจ่ายทุกเดือน',
        tone: 'sage'
    },
    {
        initial: 'บ',
        platform: 'TikTok',
        sourceLabel: 'ความคิดเห็นบน TikTok',
        text: 'ชอบไอเดียนี้มากเลยค่ะ ยอมรับว่าแต่ละเดือนเสียผ้าอนามัยไปเยอะมากกก สนับสนุนนะคะ',
        tone: 'rose'
    }
];

function initOnlineCommentsMarquee() {
    const row1Track = document.getElementById('voices-track-row-1');
    const row2Track = document.getElementById('voices-track-row-2');
    const section = document.getElementById('community-voices');
    if (!row1Track || !row2Track || !section) return;

    const items = Array.isArray(ONLINE_COMMENTS)
        ? ONLINE_COMMENTS.filter(item => item && item.text)
        : [];

    if (items.length === 0) {
        section.style.display = 'none';
        return;
    }

    const avatarTones = ['rose', 'charcoal', 'sand', 'blush', 'sage'];

    function extractInitial(raw) {
        const cleaned = String(raw || '').trim();
        if (!cleaned) return 'U';
        const chars = Array.from(cleaned);
        const first = chars.find(ch => /[\p{L}\p{N}]/u.test(ch)) || chars[0];
        return /^[a-z]$/.test(first) ? first.toUpperCase() : first;
    }

    function formatMaskedName(item) {
        const initial = extractInitial(item.initial || item.name);
        return { initial, masked: `${initial}XXX` };
    }

    function getPlatformIconClass(platform) {
        const key = String(platform || '').toLowerCase();
        if (key.includes('instagram') || key === 'ig') return 'fab fa-instagram';
        if (key.includes('facebook') || key === 'fb') return 'fab fa-facebook';
        if (key.includes('twitter') || key === 'x') return 'fab fa-x-twitter';
        if (key.includes('line')) return 'fab fa-line';
        return 'fab fa-tiktok';
    }

    function createVoiceCard(item, idx) {
        const { initial, masked } = formatMaskedName(item);
        const tone = item.tone || avatarTones[idx % avatarTones.length];

        const card = document.createElement('article');
        card.className = 'voice-card';

        const header = document.createElement('div');
        header.className = 'voice-card-header';

        const avatar = document.createElement('div');
        avatar.className = `voice-avatar voice-avatar--${tone}`;
        avatar.setAttribute('aria-hidden', 'true');
        avatar.textContent = initial;

        const meta = document.createElement('div');
        meta.className = 'voice-user-meta';

        const nameEl = document.createElement('span');
        nameEl.className = 'voice-username';
        nameEl.textContent = masked;

        const platformEl = document.createElement('span');
        platformEl.className = 'voice-platform';
        const icon = document.createElement('i');
        icon.className = getPlatformIconClass(item.platform);
        icon.setAttribute('aria-hidden', 'true');
        platformEl.appendChild(icon);
        platformEl.appendChild(document.createTextNode(item.sourceLabel || item.platform || 'Online'));

        meta.appendChild(nameEl);
        meta.appendChild(platformEl);

        header.appendChild(avatar);
        header.appendChild(meta);

        const textEl = document.createElement('p');
        textEl.className = 'voice-text';
        textEl.textContent = item.text;

        card.appendChild(header);
        card.appendChild(textEl);
        return card;
    }

    function populateRow(trackEl, rowItems) {
        trackEl.innerHTML = '';
        if (rowItems.length === 0) return;

        // Ensure each half-group has at least 6 cards so wide screens never show a seam
        const repeatCount = Math.max(2, Math.ceil(6 / rowItems.length));

        const buildGroup = (isClone) => {
            const group = document.createElement('div');
            group.className = 'voices-marquee-group';
            if (isClone) group.setAttribute('aria-hidden', 'true');

            for (let r = 0; r < repeatCount; r++) {
                rowItems.forEach((item, idx) => {
                    group.appendChild(createVoiceCard(item, idx));
                });
            }
            return group;
        };

        trackEl.appendChild(buildGroup(false));
        trackEl.appendChild(buildGroup(true));
    }

    const midpoint = Math.ceil(items.length / 2);
    const row1Items = items.slice(0, midpoint);
    const row2Items = items.slice(midpoint);

    populateRow(row1Track, row1Items);
    populateRow(row2Track, row2Items.length > 0 ? row2Items : row1Items);
}

// 14. Document Ready Hook
document.addEventListener('DOMContentLoaded', async () => {
    // Load impact counter stats and 2-screen hero transition on home page
    initHeroStageTransition();
    initImpactCounter();

    // Draw continuous step arrows, sticky stack depth, community voices, and press shelf on home page
    initHowItWorksConnectors();
    initEcosystemStackDepth();
    initOnlineCommentsMarquee();
    initPressShelf();

    // Load Bare Minimum's Partner marketplace on advertisers page
    initPartnerMarketplace();

    // Load dispenser locations from backoffice API only on map pages
    const hasMapOrList = document.getElementById('map') || document.getElementById('location-items');
    if (hasMapOrList) {
        await loadDispenserLocations();
        renderLocationsList();
    }

    // Wait until Longdo Map library finishes load, then initialize map
    const mapContainer = document.getElementById('map');
    if (mapContainer) {
        if (typeof longdo !== 'undefined') {
            initMap();
        } else {
            // Fallback check
            const checkMapLib = setInterval(() => {
                if (typeof longdo !== 'undefined') {
                    initMap();
                    clearInterval(checkMapLib);
                }
            }, 300);
            // Clear check after 10 seconds to avoid infinite loop
            setTimeout(() => clearInterval(checkMapLib), 10000);
        }
    }

    initScrollReveal();
    setupModals();
    initGeneralUI();
    highlightActiveNavLink();
    initTabScrollAnimation();
});
