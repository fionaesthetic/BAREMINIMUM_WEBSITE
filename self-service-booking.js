// ============================================================================
// Bare Minimum Media — Customer Self-Service 5-Step Campaign Portal
// Mirrors the 5 steps of "ขั้นตอนการเริ่มแคมเปญกับเรา":
//   Step 1: Campaign Planning (Slot Availability Grid + Quick Info + Quotation)
//   Step 2: Payment (Bank Info + Slip Upload)
//   Step 3: Upload Your Ads (15s Video Upload + Specs)
//   Step 4: Go Live (Readiness Checklist & Personal Schedule)
//   Step 5: Performance Report (Post-Campaign Engagement Data Info)
// Strictly private: shows aggregate slot availability + own campaigns only.
// ============================================================================

(function () {
    const STORAGE_KEY = 'bm_self_service_bookings_v1';
    const MAX_SLOTS_DEFAULT = 20;

    function getApiBase() {
        if (typeof apiUrl === 'string' && apiUrl) return apiUrl;
        return (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
            ? 'http://localhost:8080'
            : 'https://bareminimum-production.up.railway.app';
    }

    async function safeReadJSON(res) {
        const text = await res.text();
        if (!text) return {};
        try {
            return JSON.parse(text);
        } catch {
            return {};
        }
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function roundMoney(val) {
        return Math.round((Number(val) || 0) * 100) / 100;
    }

    function formatTHB(val) {
        return (Number(val) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function parseISO(iso) {
        const [y, m, d] = String(iso).split('-').map(Number);
        return new Date(y, (m || 1) - 1, d || 1);
    }

    function toISO(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function addDays(date, days) {
        const c = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        c.setDate(c.getDate() + days);
        return c;
    }

    function getMondayOf(date) {
        const c = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const day = c.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        c.setDate(c.getDate() + diff);
        return c;
    }

    function formatThaiDate(iso, short = true) {
        if (!iso) return '-';
        const d = parseISO(iso);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleDateString('th-TH', {
            day: 'numeric',
            month: short ? 'short' : 'long',
            year: short ? '2-digit' : 'numeric'
        });
    }

    function nowDateTimeLocal() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function slotStatusLabel(status) {
        if (status === 'confirmed') return 'Confirmed (ยืนยันสล็อตแล้ว)';
        if (status === 'reserved') return 'Reserved (จองแล้ว — รอทีมงานยืนยัน)';
        if (status === 'cancelled') return 'Cancelled';
        return 'Booked (รอชำระเงินและอัปโหลดวิดีโอ)';
    }

    function loadSavedRefs() {
        try {
            const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
            return Array.isArray(arr) ? arr.filter(x => x && x.booking_code && x.access_token) : [];
        } catch {
            return [];
        }
    }

    function saveBookingRef(bookingCode, accessToken) {
        if (!bookingCode || !accessToken) return;
        const code = String(bookingCode).trim().toUpperCase();
        const token = String(accessToken).trim();
        const refs = loadSavedRefs().filter(x => String(x.booking_code).toUpperCase() !== code);
        refs.unshift({ booking_code: code, access_token: token });
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(refs.slice(0, 30)));
        } catch (err) {
            console.warn('Unable to save booking ref:', err);
        }
    }

    function removeBookingRef(bookingCode) {
        if (!bookingCode) return;
        const code = String(bookingCode).trim().toUpperCase();
        const refs = loadSavedRefs().filter(x => String(x.booking_code).toUpperCase() !== code);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(refs));
        } catch (err) {
            console.warn('Unable to remove booking ref:', err);
        }
    }

    function isBookingPaid(b) {
        if (!b) return false;
        return b.payment_status === 'paid'
            || b.payment_status === 'deposit'
            || Number(b.paid_amount) > 0
            || (Array.isArray(b.payments) && b.payments.length > 0);
    }

    function getCustomerCampaignStatus(b) {
        if (!b) return { key: 'waiting_payment', label: 'Waiting for payment', pillCls: 'pill-booked', style: '' };
        if (b.slot_status === 'cancelled') {
            return { key: 'cancelled', label: 'Cancelled', pillCls: 'pill-cancelled', style: 'background:#fee2e2;color:#b91c1c;' };
        }
        if (b.review_status === 'issue') {
            return { key: 'issue', label: 'Issue Found', pillCls: 'pill-cancelled', style: 'background:#fee2e2;color:#b91c1c;' };
        }
        const isConfirmed = (b.review_status === 'approved' && Boolean(b.payment_confirmed) && Boolean(b.video_confirmed))
            || b.slot_status === 'confirmed';
        if (isConfirmed) {
            return { key: 'confirmed', label: 'Confirmed', pillCls: 'pill-confirmed', style: '' };
        }
        const isPaid = b.payment_status === 'paid' || b.payment_status === 'deposit';
        const hasVideo = b.video_ad_status === 'uploaded' && Boolean(b.video_ad_url);
        if (!isPaid) {
            return { key: 'waiting_payment', label: 'Waiting for payment', pillCls: 'pill-booked', style: '' };
        }
        if (!hasVideo) {
            return { key: 'waiting_video', label: 'Waiting for Video Ads Upload', pillCls: 'pill-booked', style: '' };
        }
        return { key: 'pending', label: 'Pending', pillCls: 'pill-deposit', style: '' };
    }

    function getSubmissionCountdown(b) {
        if (!b || b.slot_status !== 'booked') return null;
        const hasPaid = b.payment_status === 'paid' || b.payment_status === 'deposit';
        const hasVideo = b.video_ad_status === 'uploaded' && Boolean(b.video_ad_url);
        if (hasPaid && hasVideo) return null;

        const windowDays = Number(state.submissionDeadlineDays) || 7;
        const candidates = [];
        if (b.created_at) {
            const createdDate = new Date(b.created_at);
            if (!Number.isNaN(createdDate.getTime())) {
                candidates.push(new Date(createdDate.getTime() + windowDays * 24 * 60 * 60 * 1000));
            }
        }
        if (b.start_date) {
            const cutoffDay = addDays(parseISO(b.start_date), -windowDays);
            candidates.push(new Date(`${toISO(cutoffDay)}T23:59:59+07:00`));
        }
        if (candidates.length === 0) return null;

        candidates.sort((a, c) => a.getTime() - c.getTime());
        const deadline = candidates[0];
        const diffMs = deadline.getTime() - Date.now();
        const deadlineISO = toISO(deadline);

        const missing = [];
        if (!hasPaid) missing.push('หลักฐานการชำระเงิน');
        if (!hasVideo) missing.push('วิดีโอ 15 วินาที');

        let daysLeft = 0;
        let label = 'ครบกำหนดส่งแล้ว';
        let shortBadge = '⏰ ครบกำหนด';
        let urgent = true;

        if (diffMs > 0) {
            const todayMidnight = parseISO(toISO(new Date()));
            const deadlineMidnight = parseISO(deadlineISO);
            const calDays = Math.round((deadlineMidnight.getTime() - todayMidnight.getTime()) / (24 * 60 * 60 * 1000));
            const hoursLeft = Math.max(1, Math.ceil(diffMs / (60 * 60 * 1000)));
            daysLeft = Math.max(0, calDays);
            if (daysLeft === 0) {
                label = `ต้องส่งภายในวันนี้ (เหลืออีก ${hoursLeft} ชม.)`;
                shortBadge = `⏰ ภายในวันนี้`;
                urgent = true;
            } else {
                label = `เหลือเวลาอีก ${daysLeft} วัน`;
                shortBadge = `⏰ เหลือ ${daysLeft} วัน`;
                urgent = daysLeft <= 2;
            }
        }

        return {
            daysLeft,
            deadlineISO,
            label,
            shortBadge,
            urgent,
            missingText: missing.join(' และ ')
        };
    }

    function computeMinStartMondayISO(advanceDays = 7) {
        const now = new Date();
        const minDate = addDays(now, advanceDays);
        const dow = minDate.getDay(); // 0=Sun..6=Sat
        const offset = (1 - dow + 7) % 7;
        return toISO(addDays(minDate, offset));
    }

    const todayMondayISO = toISO(getMondayOf(new Date()));
    const defaultMinStartMondayISO = computeMinStartMondayISO(7);

    const state = {
        isOpen: false,
        loading: false,
        errorMsg: '',
        successMsg: '',
        currentStep: 1, // 1..4
        showMyDrawer: false,

        // Public boolean availability (never exposes exact slot counts)
        maxSlots: MAX_SLOTS_DEFAULT,
        minDispensers: 2,
        currentMonday: todayMondayISO,
        minStartMonday: defaultMinStartMondayISO,
        advanceBookingDays: 7,
        submissionDeadlineDays: 7,
        calendarInitialized: false,
        dispensers: [],
        unavailable: {}, // unavailable[machineID][weekStart] = true
        settings: {
            company_name_th: 'บริษัท แบร์ มินิมัม มีเดีย จำกัด',
            company_name_en: 'Bare Minimum Media Co., Ltd.',
            branch_name: 'สำนักงานใหญ่',
            email: 'hello@bareminimum.co.th',
            bank_name: '',
            bank_account_name: 'บริษัท แบร์ มินิมัม มีเดีย จำกัด',
            bank_account_number: '',
            bank_branch: '',
            is_vat_registered: false,
            vat_rate: 7,
            default_wht_rate: 2,
            standard_weekly_price: 1999,
            default_deposit_percent: 50,
            default_sku_name: 'ค่าบริการสื่อโฆษณาหน้าจอดิจิทัล ณ จุดบริการ (Place-based Digital Screen Ads) รายสัปดาห์',
            quotation_validity_days: 30,
            quotation_terms: ''
        },

        // Calendar pagination (6 weeks visible at once, starting from earliest bookable Monday)
        calendarBaseMonday: defaultMinStartMondayISO,

        // Customer's own campaigns ONLY
        myItems: [],
        activeCode: '',
        editingCode: '',
        confirmDeleteCode: '',
        deletingCode: '',

        // Lookup & Magic Link email recovery form
        lookupCode: '',
        lookupEmail: '',
        lookingUp: false,
        lookupError: '',
        magicEmail: '',
        sendingMagic: false,
        magicSuccess: '',
        magicError: '',

        // Step 1: Campaign Planning form
        selectedDispenserIds: [],
        slotsPerWeek: 1,
        selectedStartMonday: '',
        selectedEndMonday: '',
        showCorporateFields: false,
        form: {
            company_name: '',
            brand_name: '',
            campaign_name: '',
            contact_person: '',
            contact_phone: '',
            contact_email: '',
            tax_id: '',
            branch_name: 'สำนักงานใหญ่',
            address: '',
            billing_mode: 'combined', // full payment only
            wht_exempt: true
        },
        submittingBooking: false,

        // Step 2: Payment form
        editingPaymentId: 0,
        confirmDeletePaymentId: 0,
        deletingPayment: false,
        payType: 'full',
        payAmount: '',
        payWHTAmount: '0',
        payDateTime: nowDateTimeLocal(),
        payNotes: '',
        paySlipURL: '',
        paySlipName: '',
        payWHTDocURL: '',
        payWHTDocName: '',
        uploadingSlip: false,
        uploadingWHT: false,
        submittingPayment: false,

        // Step 3: Upload Video form
        videoDraftURL: '',
        videoDraftName: '',
        videoDraftNotes: '',
        uploadingVideo: false,
        savingVideo: false,
        confirmDeleteVideo: false,
        deletingVideo: false
    };

    // ---- Helpers ----
    function getCalendarWeeks() {
        const base = parseISO(state.calendarBaseMonday);
        const list = [];
        for (let i = 0; i < 6; i++) {
            const ws = addDays(base, i * 7);
            list.push({ start: toISO(ws), end: toISO(addDays(ws, 6)) });
        }
        return list;
    }

    function getSelectedWeeksList() {
        if (!state.selectedStartMonday) return [];
        const endMon = state.selectedEndMonday || state.selectedStartMonday;
        const start = parseISO(state.selectedStartMonday);
        const end = parseISO(endMon);
        if (end < start) return [];
        const list = [];
        let cur = start;
        let guard = 0;
        while (cur <= end && guard < 52) {
            list.push({ start: toISO(cur), end: toISO(addDays(cur, 6)) });
            cur = addDays(cur, 7);
            guard++;
        }
        return list;
    }

    function isMachineWeekUnavailable(machineId, weekStartISO) {
        return Boolean(state.unavailable[machineId] && state.unavailable[machineId][weekStartISO]);
    }

    function isWeekSelectable(weekStartISO) {
        const minMon = state.minStartMonday || defaultMinStartMondayISO;
        if (weekStartISO < minMon) return false;
        const targets = state.selectedDispenserIds.length > 0
            ? state.selectedDispenserIds
            : state.dispensers.map(d => d.id);
        if (targets.length === 0) return false;
        return targets.every(mid => !isMachineWeekUnavailable(mid, weekStartISO));
    }

    function getSelectionCapacityIssues() {
        const weeks = getSelectedWeeksList();
        const issues = [];
        state.selectedDispenserIds.forEach(mid => {
            const disp = state.dispensers.find(d => d.id === mid);
            const name = disp ? disp.name : mid;
            weeks.forEach(wk => {
                if (isMachineWeekUnavailable(mid, wk.start)) {
                    issues.push(`${name} (${formatThaiDate(wk.start, true)} ไม่ว่าง)`);
                }
            });
        });
        return issues;
    }

    function computeFinancials() {
        const weeks = getSelectedWeeksList();
        const weeksCount = weeks.length;
        const dispCount = state.selectedDispenserIds.length;
        const slots = Math.max(1, Number(state.slotsPerWeek) || 1);
        const unitPrice = Number(state.settings.standard_weekly_price) || 1999;
        const totalUnits = weeksCount * dispCount * slots;
        const subtotal = roundMoney(totalUnits * unitPrice);
        const applyVAT = Boolean(state.settings.is_vat_registered);
        const vatRate = Number(state.settings.vat_rate) || 7;
        const vatAmount = applyVAT ? roundMoney(subtotal * vatRate / 100) : 0;
        const totalAmount = roundMoney(subtotal + vatAmount);
        const whtExempt = !state.showCorporateFields;
        const whtRate = Number(state.settings.default_wht_rate) || 2;
        const whtAmount = (!whtExempt && whtRate > 0) ? roundMoney(subtotal * whtRate / 100) : 0;
        const netPayable = roundMoney(Math.max(0, totalAmount - whtAmount));
        const depPct = Number(state.settings.default_deposit_percent) || 50;
        const depositAmount = roundMoney(totalAmount * depPct / 100);
        const depositWht = (!whtExempt && whtRate > 0) ? roundMoney(whtAmount * depPct / 100) : 0;
        const depositNetPayable = roundMoney(Math.max(0, depositAmount - depositWht));

        return {
            weeksCount, dispCount, slots, unitPrice, totalUnits,
            subtotal, applyVAT, vatRate, vatAmount, totalAmount,
            whtExempt, whtRate, whtAmount, netPayable,
            depPct, depositAmount, depositNetPayable
        };
    }

    function getActiveItem() {
        if (!state.activeCode) return null;
        return state.myItems.find(it => it.booking.booking_code === state.activeCode) || null;
    }

    function myBookingsForMachineWeek(machineId, weekStartISO) {
        return state.myItems
            .map(it => it.booking)
            .filter(b => {
                if (!b || b.slot_status === 'cancelled') return false;
                if (Array.isArray(b.slots) && b.slots.length > 0) {
                    return b.slots.some(s => s.vending_machine_id === machineId && s.week_start === weekStartISO);
                }
                const hasMachine = Array.isArray(b.dispenser_ids) && b.dispenser_ids.includes(machineId);
                return hasMachine && weekStartISO >= b.start_date && weekStartISO <= b.end_date;
            });
    }

    function recommendedStepForBooking(b) {
        if (!b) return 1;
        const hasPaid = b.payment_status === 'paid' || b.payment_status === 'deposit';
        const hasVideo = b.video_ad_status === 'uploaded' && Boolean(b.video_ad_url);
        if (!hasPaid) return 2;
        if (!hasVideo) return 3;
        return 4;
    }

    function prefillPaymentForBooking(b, forcedType) {
        if (!b) return;
        let type = forcedType;
        if (!type) {
            if (b.payment_status === 'deposit') type = 'remaining';
            else type = 'full';
        }
        if (type === 'deposit') type = 'full';
        state.payType = type;

        const total = Number(b.total_amount) || 0;
        const whtTotal = (!b.wht_exempt && Number(b.wht_rate) > 0) ? (Number(b.wht_amount) || 0) : 0;
        const remaining = Number(b.remaining_balance) || 0;
        const whtCredited = Number(b.wht_credited_amount) || 0;

        if (type === 'remaining') {
            const remWht = roundMoney(Math.max(0, whtTotal - whtCredited));
            state.payWHTAmount = remWht > 0 ? String(remWht) : '0';
            state.payAmount = String(roundMoney(Math.max(0, remaining - remWht)));
        } else {
            state.payWHTAmount = whtTotal > 0 ? String(whtTotal) : '0';
            state.payAmount = String(roundMoney(Math.max(0, total - whtTotal)));
        }
        state.payDateTime = nowDateTimeLocal();
        state.payNotes = '';
        state.paySlipURL = '';
        state.paySlipName = '';
        state.payWHTDocURL = '';
        state.payWHTDocName = '';
    }

    function selectCampaign(bookingCode, targetStep) {
        const item = state.myItems.find(it => it.booking.booking_code === bookingCode);
        if (!item) return;
        state.activeCode = item.booking.booking_code;
        state.editingCode = '';
        state.editingPaymentId = 0;
        state.confirmDeletePaymentId = 0;
        state.confirmDeleteVideo = false;
        state.confirmDeleteCode = '';
        state.showMyDrawer = false;
        state.errorMsg = '';
        prefillPaymentForBooking(item.booking);
        state.videoDraftURL = item.booking.video_ad_url || '';
        state.videoDraftName = item.booking.video_ad_url ? 'ไฟล์วิดีโอที่อัปโหลดแล้ว' : '';
        state.videoDraftNotes = item.booking.video_ad_notes || '';
        state.currentStep = targetStep || recommendedStepForBooking(item.booking);
        render();
    }

    function startEditCampaign(bookingCode) {
        const item = state.myItems.find(it => it.booking.booking_code === bookingCode);
        if (!item) return;
        const b = item.booking;
        if (b.slot_status === 'cancelled') {
            state.errorMsg = 'แคมเปญนี้ถูกยกเลิกแล้ว ไม่สามารถแก้ไขได้ กรุณาจองสล็อตใหม่';
            render();
            return;
        }
        state.activeCode = b.booking_code;
        state.editingCode = b.booking_code;
        state.confirmDeleteCode = '';
        state.showMyDrawer = false;
        state.errorMsg = '';
        state.successMsg = '';

        const isCorp = !b.wht_exempt;
        state.showCorporateFields = isCorp;

        const cust = b.customer || {};
        let brandName = '';
        let campaignName = String(b.campaign_name || '').trim();
        if (campaignName.includes(' — ')) {
            const parts = campaignName.split(' — ');
            brandName = parts[0].trim();
            campaignName = parts.slice(1).join(' — ').trim();
        } else if (!isCorp && cust.company_name && cust.company_name !== cust.contact_person) {
            brandName = cust.company_name;
        }

        state.form = {
            company_name: isCorp ? (cust.company_name || '') : '',
            brand_name: brandName,
            campaign_name: campaignName,
            contact_person: cust.contact_person || '',
            contact_phone: cust.contact_phone || '',
            contact_email: cust.contact_email || '',
            tax_id: isCorp ? (cust.tax_id || '') : '',
            branch_name: cust.branch_name || 'สำนักงานใหญ่',
            address: isCorp ? (cust.address || '') : '',
            billing_mode: 'combined',
            wht_exempt: !isCorp
        };

        state.selectedDispenserIds = Array.isArray(b.dispenser_ids) && b.dispenser_ids.length > 0
            ? [...b.dispenser_ids]
            : state.dispensers.map(d => d.id);
        state.slotsPerWeek = Math.max(1, Number(b.slots_per_week) || 1);
        state.selectedStartMonday = b.start_date ? toISO(getMondayOf(parseISO(b.start_date))) : '';
        state.selectedEndMonday = b.end_date ? toISO(getMondayOf(parseISO(b.end_date))) : state.selectedStartMonday;
        if (state.selectedStartMonday && state.selectedStartMonday >= (state.currentMonday || todayMondayISO)) {
            state.calendarBaseMonday = state.selectedStartMonday;
        }

        state.currentStep = 1;
        loadAvailabilityAndMyBookings();
    }

    function cancelEditCampaign() {
        const code = state.editingCode || state.activeCode;
        state.editingCode = '';
        state.errorMsg = '';
        if (code) {
            const item = state.myItems.find(it => it.booking.booking_code === code);
            if (item) {
                state.currentStep = recommendedStepForBooking(item.booking);
                render();
                return;
            }
        }
        render();
    }

    function startNewCampaign() {
        state.activeCode = '';
        state.editingCode = '';
        state.editingPaymentId = 0;
        state.confirmDeleteCode = '';
        state.currentStep = 1;
        state.showMyDrawer = false;
        state.errorMsg = '';
        state.successMsg = '';
        state.selectedStartMonday = '';
        state.selectedEndMonday = '';
        if (state.dispensers.length > 0) {
            state.selectedDispenserIds = state.dispensers.map(d => d.id);
        }
        render();
    }

    // ---- API Calls ----
    async function loadAvailabilityAndMyBookings() {
        state.loading = true;
        state.errorMsg = '';
        render();

        try {
            const baseDate = parseISO(state.calendarBaseMonday);
            const startWindow = toISO(addDays(baseDate, -14));
            const endWindow = toISO(addDays(baseDate, 180));

            const reqSlots = Math.max(1, Number(state.slotsPerWeek) || 1);
            const availRes = await fetch(`${getApiBase()}/api/public/sales/availability?start_date=${encodeURIComponent(startWindow)}&end_date=${encodeURIComponent(endWindow)}&slots=${encodeURIComponent(reqSlots)}`);
            if (!availRes.ok) throw new Error(`ไม่สามารถโหลดข้อมูลสล็อตว่างได้ (HTTP ${availRes.status})`);

            const data = await availRes.json();
            state.minDispensers = Number(data.min_dispensers) || 2;
            state.currentMonday = data.current_monday || todayMondayISO;
            state.minStartMonday = data.min_start_monday || defaultMinStartMondayISO;
            state.advanceBookingDays = Number(data.advance_booking_days) || 7;
            state.submissionDeadlineDays = Number(data.submission_deadline_days) || 7;
            if (!state.calendarInitialized && !state.editingCode) {
                state.calendarBaseMonday = state.minStartMonday;
                state.calendarInitialized = true;
            }
            state.dispensers = Array.isArray(data.dispensers) ? data.dispensers : [];
            state.unavailable = data.unavailable && typeof data.unavailable === 'object' ? data.unavailable : {};
            if (data.settings) {
                state.settings = Object.assign({}, state.settings, data.settings);
            }
            if (state.selectedDispenserIds.length === 0 && state.dispensers.length > 0) {
                state.selectedDispenserIds = state.dispensers.map(d => d.id);
            }

            const savedRefs = loadSavedRefs();
            if (savedRefs.length > 0) {
                try {
                    const res = await fetch(`${getApiBase()}/api/public/sales/bookings/lookup`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ bookings: savedRefs })
                    });
                    if (res.ok) {
                        const lData = await res.json();
                        state.myItems = Array.isArray(lData.items) ? lData.items : [];
                    }
                } catch (err) {
                    console.warn('Could not refresh saved campaigns:', err);
                }
            }
        } catch (err) {
            state.errorMsg = err.message || 'ไม่สามารถเชื่อมต่อระบบจองสล็อตได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง';
        } finally {
            state.loading = false;
            render();
        }
    }

    function buildLocalMagicLink(item) {
        if (!item || !item.booking || !item.access_token) return '';
        const base = window.location.origin + window.location.pathname;
        const params = new URLSearchParams({
            code: item.booking.booking_code,
            token: item.access_token
        });
        return `${base}?${params.toString()}`;
    }

    async function handleSendMagicLinkEmail() {
        const email = state.magicEmail.trim();
        if (!email || !email.includes('@')) {
            state.magicError = 'กรุณากรอกอีเมลให้ถูกต้อง';
            state.magicSuccess = '';
            renderMyDrawer();
            return;
        }
        state.sendingMagic = true;
        state.magicError = '';
        state.magicSuccess = '';
        renderMyDrawer();

        try {
            const res = await fetch(`${getApiBase()}/api/public/sales/magic-link`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email })
            });
            const data = await safeReadJSON(res);
            if (!res.ok) {
                throw new Error(data.error || (res.status === 404 ? 'ไม่พบอีเมลที่จองไว้' : 'ไม่สามารถส่งอีเมล Campaign Link ได้ในขณะนี้'));
            }
            state.magicSuccess = data.message || 'ส่ง Campaign Link ไปยังอีเมลของคุณเรียบร้อยแล้ว กรุณาตรวจสอบกล่องจดหมาย';
            state.magicEmail = '';
        } catch (err) {
            const msg = (err && err.message) ? String(err.message) : '';
            state.magicError = (!msg || /expected pattern|unexpected token|json/i.test(msg))
                ? 'ไม่พบอีเมลที่จองไว้'
                : msg;
        } finally {
            state.sendingMagic = false;
            renderMyDrawer();
        }
    }

    async function openFromMagicLinkParams(code, token) {
        const modal = document.getElementById('modal-self-service');
        if (!modal) return;
        state.isOpen = true;
        state.loading = true;
        state.errorMsg = '';
        state.successMsg = '';
        state.showMyDrawer = false;
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
        render();

        try {
            const res = await fetch(`${getApiBase()}/api/public/sales/bookings/lookup`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ booking_code: code, access_token: token })
            });
            const data = await res.json();
            if (!res.ok || !data.booking) {
                throw new Error(data.error || 'ลิงก์ไม่ถูกต้องหรือแคมเปญนี้ไม่พร้อมใช้งานแล้ว');
            }
            saveBookingRef(data.booking.booking_code, data.access_token || token);
            await loadAvailabilityAndMyBookings();
            state.successMsg = `เปิดแคมเปญ ${data.booking.booking_code} จาก Campaign Link เรียบร้อยแล้ว`;
            selectCampaign(data.booking.booking_code);
        } catch (err) {
            state.loading = false;
            state.errorMsg = err.message || 'ไม่สามารถเปิดแคมเปญจาก Campaign Link ได้';
            await loadAvailabilityAndMyBookings();
        }
    }

    async function handleLookup() {
        const code = state.lookupCode.trim().toUpperCase();
        const email = state.lookupEmail.trim();
        if (!code || !email) {
            state.lookupError = 'กรุณากรอกรหัสการจองและอีเมลที่ใช้จอง';
            render();
            return;
        }
        state.lookingUp = true;
        state.lookupError = '';
        render();
        try {
            const res = await fetch(`${getApiBase()}/api/public/sales/bookings/lookup`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ booking_code: code, email })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'ไม่พบแคมเปญที่ตรงกับรหัสจองและอีเมลนี้');
            saveBookingRef(data.booking.booking_code, data.access_token);
            const idx = state.myItems.findIndex(it => it.booking.booking_code === data.booking.booking_code);
            const entry = { booking: data.booking, access_token: data.access_token };
            if (idx >= 0) state.myItems[idx] = entry;
            else state.myItems.unshift(entry);
            state.lookupCode = '';
            state.lookupEmail = '';
            state.successMsg = `เปิดแคมเปญ ${data.booking.booking_code} เรียบร้อยแล้ว`;
            selectCampaign(data.booking.booking_code);
        } catch (err) {
            state.lookupError = err.message || 'ไม่สามารถค้นหาแคมเปญได้';
            render();
        } finally {
            state.lookingUp = false;
        }
    }

    async function handleCreateBooking() {
        const weeks = getSelectedWeeksList();
        if (state.selectedDispenserIds.length < state.minDispensers) {
            state.errorMsg = `กรุณาเลือกอย่างน้อย ${state.minDispensers} ตู้`;
            render();
            return;
        }
        if (weeks.length === 0) {
            state.errorMsg = 'กรุณาคลิกเลือกสัปดาห์เริ่ม–สิ้นสุดบนปฏิทินด้านบนก่อน';
            render();
            return;
        }
        if (getSelectionCapacityIssues().length > 0) {
            state.errorMsg = 'บางสัปดาห์ที่เลือกมีสล็อตว่างไม่เพียงพอ กรุณาเลือกสัปดาห์อื่นหรือลดจำนวนสล็อต';
            render();
            return;
        }

        const f = state.form;
        const isCorp = Boolean(state.showCorporateFields);
        if (!f.campaign_name.trim()) {
            state.errorMsg = 'กรุณากรอก ชื่อแคมเปญ';
            render();
            return;
        }
        if (isCorp && !f.brand_name.trim()) {
            state.errorMsg = 'สำหรับนิติบุคคล กรุณากรอก ชื่อแบรนด์';
            render();
            return;
        }
        if (!f.contact_person.trim() || !f.contact_phone.trim() || !f.contact_email.trim()) {
            state.errorMsg = 'กรุณากรอก ชื่อผู้ติดต่อ, เบอร์โทรศัพท์ และอีเมล ให้ครบถ้วน';
            render();
            return;
        }
        if (isCorp && (!f.company_name.trim() || !f.tax_id.trim() || !f.address.trim())) {
            state.errorMsg = 'สำหรับนิติบุคคล กรุณากรอก ชื่อบริษัท, เลขประจำตัวผู้เสียภาษี 13 หลัก และที่อยู่บริษัท ให้ครบถ้วน';
            render();
            return;
        }

        state.submittingBooking = true;
        state.errorMsg = '';
        state.successMsg = '';
        render();

        try {
            const payload = {
                is_corporate: isCorp,
                company_name: isCorp ? f.company_name.trim() : (f.brand_name.trim() || f.contact_person.trim()),
                brand_name: f.brand_name.trim(),
                campaign_name: f.campaign_name.trim(),
                contact_person: f.contact_person.trim(),
                contact_phone: f.contact_phone.trim(),
                contact_email: f.contact_email.trim(),
                tax_id: isCorp ? f.tax_id.trim() : '',
                branch_name: isCorp ? (f.branch_name.trim() || 'สำนักงานใหญ่') : 'สำนักงานใหญ่',
                address: isCorp ? f.address.trim() : '',
                start_date: weeks[0].start,
                end_date: weeks[weeks.length - 1].end,
                slots_per_week: Math.max(1, Number(state.slotsPerWeek) || 1),
                dispenser_ids: state.selectedDispenserIds,
                billing_mode: 'combined',
                wht_exempt: !isCorp
            };

            const res = await fetch(`${getApiBase()}/api/public/sales/bookings`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'ไม่สามารถจองสล็อตได้');

            saveBookingRef(data.booking.booking_code, data.access_token);
            state.myItems.unshift({ booking: data.booking, access_token: data.access_token });
            state.selectedStartMonday = '';
            state.selectedEndMonday = '';
            state.successMsg = data.email_sent
                ? `จองสล็อตสำเร็จ! รหัส ${data.booking.booking_code} — ส่งอีเมลยืนยันพร้อม Campaign Link ไปที่ ${f.contact_email.trim()} เรียบร้อยแล้ว`
                : `จองสล็อตสำเร็จ! รหัสแคมเปญของคุณคือ ${data.booking.booking_code} — คุณสามารถกด "คัดลอก Campaign Link" ด้านบนเก็บไว้เปิดดูจากทุกอุปกรณ์ได้ทันที`;

            await loadAvailabilityAndMyBookings();
            selectCampaign(data.booking.booking_code, 2);
        } catch (err) {
            state.errorMsg = err.message || 'เกิดข้อผิดพลาดในการจองสล็อต';
            state.submittingBooking = false;
            render();
        } finally {
            state.submittingBooking = false;
        }
    }

    async function handleUpdateBooking() {
        const item = state.myItems.find(it => it.booking.booking_code === state.editingCode);
        if (!item) {
            state.editingCode = '';
            render();
            return;
        }
        const b = item.booking;
        const paid = isBookingPaid(b);
        const weeks = getSelectedWeeksList();

        if (!paid) {
            if (state.selectedDispenserIds.length < state.minDispensers) {
                state.errorMsg = `กรุณาเลือกอย่างน้อย ${state.minDispensers} ตู้`;
                render();
                return;
            }
            if (weeks.length === 0) {
                state.errorMsg = 'กรุณาคลิกเลือกสัปดาห์เริ่ม–สิ้นสุดบนปฏิทินด้านบนก่อน';
                render();
                return;
            }
            if (getSelectionCapacityIssues().length > 0) {
                state.errorMsg = 'บางสัปดาห์ที่เลือกมีสล็อตว่างไม่เพียงพอ กรุณาเลือกสัปดาห์อื่นหรือลดจำนวนสล็อต';
                render();
                return;
            }
        }

        const f = state.form;
        const isCorp = paid ? !b.wht_exempt : Boolean(state.showCorporateFields);
        if (!f.campaign_name.trim()) {
            state.errorMsg = 'กรุณากรอก ชื่อแคมเปญ';
            render();
            return;
        }
        if (isCorp && !f.brand_name.trim()) {
            state.errorMsg = 'สำหรับนิติบุคคล กรุณากรอก ชื่อแบรนด์';
            render();
            return;
        }
        if (!f.contact_person.trim() || !f.contact_phone.trim() || !f.contact_email.trim()) {
            state.errorMsg = 'กรุณากรอก ชื่อผู้ติดต่อ, เบอร์โทรศัพท์ และอีเมล ให้ครบถ้วน';
            render();
            return;
        }
        if (isCorp && (!f.company_name.trim() || !f.tax_id.trim() || !f.address.trim())) {
            state.errorMsg = 'สำหรับนิติบุคคล กรุณากรอก ชื่อบริษัท, เลขประจำตัวผู้เสียภาษี 13 หลัก และที่อยู่บริษัท ให้ครบถ้วน';
            render();
            return;
        }

        state.submittingBooking = true;
        state.errorMsg = '';
        state.successMsg = '';
        render();

        try {
            const payload = {
                booking_code: b.booking_code,
                access_token: item.access_token,
                is_corporate: isCorp,
                company_name: isCorp ? f.company_name.trim() : (f.brand_name.trim() || f.contact_person.trim()),
                brand_name: f.brand_name.trim(),
                campaign_name: f.campaign_name.trim(),
                contact_person: f.contact_person.trim(),
                contact_phone: f.contact_phone.trim(),
                contact_email: f.contact_email.trim(),
                tax_id: isCorp ? f.tax_id.trim() : '',
                branch_name: isCorp ? (f.branch_name.trim() || 'สำนักงานใหญ่') : 'สำนักงานใหญ่',
                address: isCorp ? f.address.trim() : '',
                start_date: paid ? b.start_date : weeks[0].start,
                end_date: paid ? b.end_date : weeks[weeks.length - 1].end,
                slots_per_week: paid ? (b.slots_per_week || 1) : Math.max(1, Number(state.slotsPerWeek) || 1),
                dispenser_ids: paid ? (b.dispenser_ids || []) : state.selectedDispenserIds
            };

            const res = await fetch(`${getApiBase()}/api/public/sales/bookings`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'ไม่สามารถบันทึกการแก้ไขแคมเปญได้');

            item.booking = data.booking;
            state.editingCode = '';
            state.successMsg = `บันทึกการแก้ไขแคมเปญ ${data.booking.booking_code} เรียบร้อยแล้ว`;
            await loadAvailabilityAndMyBookings();
            selectCampaign(data.booking.booking_code, paid ? recommendedStepForBooking(data.booking) : 2);
        } catch (err) {
            state.errorMsg = err.message || 'เกิดข้อผิดพลาดในการแก้ไขแคมเปญ';
            state.submittingBooking = false;
            render();
        } finally {
            state.submittingBooking = false;
        }
    }

    async function handleDeleteCampaign(bookingCode) {
        const item = state.myItems.find(it => it.booking.booking_code === bookingCode);
        if (!item) return;
        if (isBookingPaid(item.booking)) {
            state.errorMsg = 'แคมเปญนี้มีการชำระเงินแล้ว ไม่สามารถลบเองได้ กรุณาติดต่อทีมงาน Bare Minimum';
            state.confirmDeleteCode = '';
            render();
            return;
        }

        state.deletingCode = bookingCode;
        state.errorMsg = '';
        state.successMsg = '';
        render();

        try {
            const qs = new URLSearchParams({
                booking_code: item.booking.booking_code,
                access_token: item.access_token
            });
            const res = await fetch(`${getApiBase()}/api/public/sales/bookings?${qs.toString()}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_code: item.booking.booking_code,
                    access_token: item.access_token
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'ไม่สามารถลบแคมเปญได้');

            removeBookingRef(bookingCode);
            state.myItems = state.myItems.filter(it => it.booking.booking_code !== bookingCode);
            state.confirmDeleteCode = '';
            if (state.editingCode === bookingCode) state.editingCode = '';
            if (state.activeCode === bookingCode) {
                state.activeCode = '';
                state.currentStep = 1;
            }
            state.successMsg = `ลบแคมเปญ ${bookingCode} เรียบร้อยแล้ว`;
            await loadAvailabilityAndMyBookings();
        } catch (err) {
            state.errorMsg = err.message || 'เกิดข้อผิดพลาดในการลบแคมเปญ';
            state.deletingCode = '';
            render();
        } finally {
            state.deletingCode = '';
        }
    }

    async function uploadFile(file, category) {
        const item = getActiveItem();
        if (!item) throw new Error('กรุณาจองสล็อตหรือเลือกแคมเปญก่อน');
        const fd = new FormData();
        fd.append('booking_code', item.booking.booking_code);
        fd.append('access_token', item.access_token);
        fd.append('category', category);
        fd.append('file', file);
        const res = await fetch(`${getApiBase()}/api/public/sales/upload`, { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'อัปโหลดไฟล์ไม่สำเร็จ');
        return data;
    }

    function toDateTimeLocal(isoStr) {
        if (!isoStr) return nowDateTimeLocal();
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return nowDateTimeLocal();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function startEditPayment(b) {
        if (!b || getCustomerCampaignStatus(b).key === 'confirmed') return;
        const payments = Array.isArray(b.payments) ? b.payments : [];
        const latest = payments[0];
        if (!latest) return;
        state.editingPaymentId = latest.id || 1;
        state.payType = latest.payment_type === 'remaining' ? 'remaining' : 'full';
        state.payAmount = String(latest.amount ?? '');
        state.payWHTAmount = String(latest.wht_amount ?? '0');
        state.payDateTime = toDateTimeLocal(latest.payment_date);
        state.paySlipURL = latest.slip_url || '';
        state.paySlipName = latest.slip_url ? 'หลักฐานการชำระเงินเดิม' : '';
        state.payWHTDocURL = latest.wht_doc_url || '';
        state.payWHTDocName = latest.wht_doc_url ? 'หนังสือรับรอง 50 ทวิ เดิม' : '';
        state.payNotes = latest.notes || '';
        state.errorMsg = '';
        state.successMsg = '';
        render();
    }

    async function handleSubmitPayment() {
        const item = getActiveItem();
        if (!item) return;
        if (getCustomerCampaignStatus(item.booking).key === 'confirmed') {
            state.errorMsg = 'แคมเปญนี้ได้รับการยืนยันแล้ว ไม่สามารถแก้ไขหลักฐานการชำระเงินได้';
            state.editingPaymentId = 0;
            render();
            return;
        }
        const amt = Number(state.payAmount) || 0;
        const whtAmt = Math.max(0, Number(state.payWHTAmount) || 0);
        if (amt <= 0) {
            state.errorMsg = 'กรุณาระบุยอดเงินโอนตามหลักฐานการชำระเงิน';
            render();
            return;
        }
        if (!state.paySlipURL) {
            state.errorMsg = 'กรุณาอัปโหลดหลักฐานการชำระเงินก่อนยืนยัน';
            render();
            return;
        }
        const requiresWHT = !item.booking.wht_exempt;
        if (requiresWHT && !state.payWHTDocURL) {
            state.errorMsg = 'สำหรับนิติบุคคล กรุณาอัปโหลดหนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) ก่อนยืนยัน';
            render();
            return;
        }

        const isEditingPay = state.editingPaymentId > 0;
        state.submittingPayment = true;
        state.errorMsg = '';
        state.successMsg = '';
        render();

        try {
            const res = await fetch(`${getApiBase()}/api/public/sales/payments`, {
                method: isEditingPay ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_code: item.booking.booking_code,
                    access_token: item.access_token,
                    payment_id: isEditingPay ? state.editingPaymentId : 0,
                    payment_type: state.payType,
                    amount: amt,
                    wht_amount: whtAmt,
                    payment_date: state.payDateTime,
                    slip_url: state.paySlipURL,
                    wht_doc_url: state.payWHTDocURL,
                    notes: state.payNotes.trim()
                })
            });
            const data = await safeReadJSON(res);
            if (!res.ok) throw new Error(data.error || 'บันทึกการชำระเงินไม่สำเร็จ');

            item.booking = data.booking;
            state.editingPaymentId = 0;
            prefillPaymentForBooking(data.booking);
            const st = getCustomerCampaignStatus(data.booking);
            if (isEditingPay) {
                state.successMsg = 'แก้ไขหลักฐานการชำระเงินเรียบร้อยแล้ว! ทีมงานจะตรวจสอบหลักฐานใหม่ให้คุณโดยเร็วที่สุด';
            } else {
                state.successMsg = st.key === 'pending'
                    ? 'รับหลักฐานการชำระเงินเรียบร้อยแล้ว! สถานะแคมเปญของคุณคือ Pending — ทีมงานจะตรวจสอบและยืนยันแคมเปญให้คุณโดยเร็วที่สุด'
                    : 'รับหลักฐานการชำระเงินเรียบร้อยแล้ว! ขั้นตอนต่อไป: อัปโหลดวิดีโอโฆษณา 15 วินาทีใน Step 3';
                state.currentStep = st.key === 'pending' ? 4 : 3;
            }
        } catch (err) {
            state.errorMsg = err.message || 'เกิดข้อผิดพลาดในการส่งหลักฐานการชำระเงิน';
        } finally {
            state.submittingPayment = false;
            render();
        }
    }

    async function handleDeletePayment(paymentId) {
        const item = getActiveItem();
        if (!item) return;
        if (getCustomerCampaignStatus(item.booking).key === 'confirmed') {
            state.errorMsg = 'แคมเปญนี้ได้รับการยืนยันแล้ว ไม่สามารถลบหลักฐานการชำระเงินได้';
            state.confirmDeletePaymentId = 0;
            render();
            return;
        }
        state.deletingPayment = true;
        state.errorMsg = '';
        state.successMsg = '';
        render();

        try {
            const qs = new URLSearchParams({
                booking_code: item.booking.booking_code,
                access_token: item.access_token
            });
            if (paymentId) qs.set('payment_id', String(paymentId));
            const res = await fetch(`${getApiBase()}/api/public/sales/payments?${qs.toString()}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_code: item.booking.booking_code,
                    access_token: item.access_token,
                    payment_id: Number(paymentId) || 0
                })
            });
            const data = await safeReadJSON(res);
            if (!res.ok) throw new Error(data.error || 'ลบหลักฐานการชำระเงินไม่สำเร็จ');

            item.booking = data.booking;
            state.editingPaymentId = 0;
            state.confirmDeletePaymentId = 0;
            prefillPaymentForBooking(data.booking);
            state.successMsg = 'ลบหลักฐานการชำระเงินเรียบร้อยแล้ว คุณสามารถอัปโหลดหลักฐานใหม่ได้ทันที';
            await loadAvailabilityAndMyBookings();
        } catch (err) {
            state.errorMsg = err.message || 'เกิดข้อผิดพลาดในการลบหลักฐานการชำระเงิน';
        } finally {
            state.deletingPayment = false;
            render();
        }
    }

    async function handleDeleteVideo() {
        const item = getActiveItem();
        if (!item) return;
        if (getCustomerCampaignStatus(item.booking).key === 'confirmed') {
            state.errorMsg = 'แคมเปญนี้ได้รับการยืนยันแล้ว ไม่สามารถลบวิดีโอโฆษณาได้';
            state.confirmDeleteVideo = false;
            render();
            return;
        }
        state.deletingVideo = true;
        state.errorMsg = '';
        state.successMsg = '';
        render();

        try {
            const qs = new URLSearchParams({
                booking_code: item.booking.booking_code,
                access_token: item.access_token
            });
            const res = await fetch(`${getApiBase()}/api/public/sales/bookings/video?${qs.toString()}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_code: item.booking.booking_code,
                    access_token: item.access_token
                })
            });
            const data = await safeReadJSON(res);
            if (!res.ok) throw new Error(data.error || 'ลบวิดีโอโฆษณาไม่สำเร็จ');

            item.booking = data.booking;
            state.videoDraftURL = '';
            state.videoDraftName = '';
            state.confirmDeleteVideo = false;
            state.successMsg = 'ลบวิดีโอโฆษณาเรียบร้อยแล้ว คุณสามารถอัปโหลดวิดีโอใหม่ได้ทันที';
            await loadAvailabilityAndMyBookings();
        } catch (err) {
            state.errorMsg = err.message || 'เกิดข้อผิดพลาดในการลบวิดีโอโฆษณา';
        } finally {
            state.deletingVideo = false;
            render();
        }
    }

    async function handleSaveVideo() {
        const item = getActiveItem();
        if (!item) return;
        if (!state.videoDraftURL) {
            state.errorMsg = 'กรุณาเลือกไฟล์วิดีโอเพื่ออัปโหลดก่อน';
            render();
            return;
        }
        state.savingVideo = true;
        state.errorMsg = '';
        state.successMsg = '';
        render();

        try {
            const res = await fetch(`${getApiBase()}/api/public/sales/bookings/video`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_code: item.booking.booking_code,
                    access_token: item.access_token,
                    video_ad_url: state.videoDraftURL,
                    video_ad_notes: state.videoDraftNotes.trim()
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'บันทึกวิดีโอโฆษณาไม่สำเร็จ');

            item.booking = data.booking;
            const st = getCustomerCampaignStatus(data.booking);
            state.successMsg = st.key === 'pending'
                ? 'อัปโหลดวิดีโอเรียบร้อยแล้ว! สถานะแคมเปญของคุณคือ Pending — รอทีมงาน Bare Minimum ตรวจสอบและยืนยัน'
                : 'อัปโหลดวิดีโอเรียบร้อยแล้ว! กรุณาแนบหลักฐานการชำระเงินใน Step 2 เพื่อส่งแคมเปญให้ทีมงานตรวจสอบ';
            state.currentStep = 4;
        } catch (err) {
            state.errorMsg = err.message || 'เกิดข้อผิดพลาดในการบันทึกวิดีโอ';
        } finally {
            state.savingVideo = false;
            render();
        }
    }

    function readThaiInteger(numStr) {
        const digits = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
        const positions = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];
        const clean = String(numStr).replace(/^0+/, '');
        if (!clean) return '';
        if (clean.length > 6) {
            return readThaiInteger(clean.slice(0, clean.length - 6)) + 'ล้าน' + readThaiInteger(clean.slice(clean.length - 6));
        }
        let out = '';
        for (let i = 0; i < clean.length; i++) {
            const d = parseInt(clean[i], 10);
            const pos = clean.length - i - 1;
            if (d === 0) continue;
            if (pos === 0 && d === 1 && clean.length > 1) out += 'เอ็ด';
            else if (pos === 1 && d === 2) out += 'ยี่สิบ';
            else if (pos === 1 && d === 1) out += 'สิบ';
            else out += digits[d] + positions[pos];
        }
        return out;
    }

    function thaiBahtText(amount) {
        const num = Math.abs(Number(amount || 0));
        const [intPart, decPart] = num.toFixed(2).split('.');
        const intText = intPart === '0' ? 'ศูนย์' : readThaiInteger(intPart);
        if (decPart === '00') return `${intText}บาทถ้วน`;
        return `${intText}บาท${readThaiInteger(decPart)}สตางค์`;
    }

    // ---- Printable Official Thai Quotation PDF ----
    function openQuotationPrint(booking) {
        if (!booking) return;
        const s = state.settings;
        const docs = Array.isArray(booking.documents) ? booking.documents : [];
        const doc = docs.find(d => d.doc_type === 'quotation_billing' || d.doc_type === 'quotation' || d.doc_type === 'billing_full')
            || docs[0]
            || {
                doc_number: booking.booking_code,
                issue_date: toISO(new Date()),
                due_date: toISO(addDays(new Date(), Number(s.quotation_validity_days) || 7))
            };
        const cust = booking.customer || {};
        const accent = s.doc_accent_color || '#222222';
        const termsHtml = escapeHtml(s.quotation_terms || '1. สล็อตโฆษณาจะได้รับการยืนยันเมื่อได้รับหลักฐานการชำระเงินแล้วเท่านั้น\n2. กรุณาอัปโหลดไฟล์วิดีโอโฆษณา 15 วินาที (9:16 MP4 ไม่มีเสียง) และรอการยืนยันจากทีมงาน Bare Minimum').replace(/\n/g, '<br>');

        const html = `<!DOCTYPE html>
<html lang="th"><head><meta charset="UTF-8"><title>ใบเสนอราคา / ใบแจ้งหนี้ ${escapeHtml(doc.doc_number)}</title>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{font-family:'IBM Plex Sans Thai',sans-serif;color:#1f2937;margin:0;padding:28px;background:#f3f4f6}
.sheet{max-width:820px;margin:0 auto;background:#fff;padding:36px 40px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.08)}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:2px solid ${accent};padding-bottom:18px;margin-bottom:20px}
.brand-logo{max-height:54px;margin-bottom:8px}.doc-title{font-size:22px;font-weight:700;color:${accent};text-align:right}
.doc-sub{font-size:13px;color:#6b7280;text-align:right}.meta-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:20px;margin-bottom:20px;font-size:13px;line-height:1.6}
.box{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px}.box-title{font-weight:700;color:${accent};margin-bottom:6px}
table{width:100%;border-collapse:collapse;margin:16px 0;font-size:13px}th{background:${accent};color:#fff;text-align:left;padding:10px 12px}
td{padding:11px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top}.num{text-align:right;white-space:nowrap}
.summary{width:320px;margin-left:auto;font-size:13px}.summary-row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f3f4f6}
.summary-total{font-size:16px;font-weight:700;color:${accent};border-top:2px solid ${accent};border-bottom:2px solid ${accent};padding:9px 0;margin-top:6px}
.bank-box{margin-top:20px;background:#faf0ee;border:1px solid #e5a89e;border-radius:8px;padding:14px 16px;font-size:13px}
.terms{margin-top:16px;font-size:12px;color:#4b5563;line-height:1.65}.sig-row{margin-top:32px;display:flex;justify-content:flex-end}
.sig-box{text-align:center;min-width:220px;font-size:12.5px}.sig-img{max-height:60px;margin-bottom:4px}
.print-actions{max-width:820px;margin:0 auto 14px;display:flex;justify-content:flex-end}
.btn-print{background:#222;color:#fff;border:none;padding:10px 20px;border-radius:999px;font-family:inherit;font-weight:600;cursor:pointer}
@media print{body{background:#fff;padding:0}.sheet{box-shadow:none;padding:12px}.print-actions{display:none}}
</style></head><body>
<div class="print-actions"><button class="btn-print" onclick="window.print()">🖨️ พิมพ์ / บันทึกเป็น PDF</button></div>
<div class="sheet">
  <div class="top">
    <div>
      ${s.company_logo_url ? `<img src="${escapeHtml(s.company_logo_url)}" class="brand-logo" alt="Logo">` : ''}
      <div style="font-weight:700;font-size:16px;">${escapeHtml(s.company_name_th || 'บริษัท แบร์ มินิมัม มีเดีย จำกัด')}</div>
      <div style="font-size:12px;color:#4b5563;">${escapeHtml(s.company_name_en || 'Bare Minimum Media Co., Ltd.')}</div>
      ${s.address ? `<div style="font-size:12px;color:#4b5563;margin-top:3px;">${escapeHtml(s.address)}</div>` : ''}
      <div style="font-size:12px;color:#4b5563;">${s.tax_id ? `เลขผู้เสียภาษี: ${escapeHtml(s.tax_id)} (${escapeHtml(s.branch_name || 'สำนักงานใหญ่')}) · ` : ''}${escapeHtml(s.email || 'hello@bareminimum.co.th')}${s.phone ? ` · ${escapeHtml(s.phone)}` : ''}</div>
    </div>
    <div>
      <div class="doc-title">ใบเสนอราคา / ใบแจ้งหนี้</div>
      <div class="doc-sub">QUOTATION / INVOICE</div>
      <div style="margin-top:8px;font-size:12.5px;text-align:right;line-height:1.6;">
        <div><strong>เลขที่เอกสาร:</strong> ${escapeHtml(doc.doc_number)}</div>
        <div><strong>รหัสจอง:</strong> ${escapeHtml(booking.booking_code)}</div>
        <div><strong>วันที่:</strong> ${escapeHtml(formatThaiDate(doc.issue_date, false))}</div>
        ${doc.due_date ? `<div><strong>ใช้ได้ถึง:</strong> ${escapeHtml(formatThaiDate(doc.due_date, false))}</div>` : ''}
      </div>
    </div>
  </div>
  <div class="meta-grid">
    <div class="box">
      <div class="box-title">ข้อมูลลูกค้า</div>
      <div><strong>${escapeHtml(cust.company_name || '-')}</strong></div>
      ${cust.tax_id ? `<div>เลขผู้เสียภาษี: ${escapeHtml(cust.tax_id)} (${escapeHtml(cust.branch_name || 'สำนักงานใหญ่')})</div>` : ''}
      ${cust.address ? `<div>ที่อยู่: ${escapeHtml(cust.address)}</div>` : ''}
      <div>ผู้ติดต่อ: ${escapeHtml(cust.contact_person || '-')} · ${escapeHtml(cust.contact_phone || '')} · ${escapeHtml(cust.contact_email || '')}</div>
    </div>
    <div class="box">
      <div class="box-title">รายละเอียดแคมเปญ</div>
      ${booking.campaign_name ? `<div><strong>แคมเปญ:</strong> ${escapeHtml(booking.campaign_name)}</div>` : ''}
      <div><strong>ช่วงออกอากาศ:</strong> ${escapeHtml(formatThaiDate(booking.start_date, true))} – ${escapeHtml(formatThaiDate(booking.end_date, true))} (${booking.weeks_count} สัปดาห์)</div>
      <div><strong>จุดติดตั้ง:</strong> ${escapeHtml((booking.dispenser_names || []).join(', '))}</div>
      <div><strong>สล็อต:</strong> ${booking.slots_per_week} สล็อต/ตู้/สัปดาห์ (รวม ${booking.total_units} หน่วย)</div>
    </div>
  </div>
  <table>
    <thead><tr><th style="width:45px;">#</th><th>รายการ</th><th class="num">จำนวน</th><th class="num">ราคา/หน่วย</th><th class="num">รวม (บาท)</th></tr></thead>
    <tbody><tr>
      <td>1</td>
      <td><strong>${escapeHtml(booking.sku_name || s.default_sku_name)}</strong><div style="font-size:12px;color:#6b7280;margin-top:4px;">${escapeHtml((booking.dispenser_names || []).join(', '))} · ${escapeHtml(formatThaiDate(booking.start_date, true))} – ${escapeHtml(formatThaiDate(booking.end_date, true))}</div></td>
      <td class="num">${booking.total_units}</td><td class="num">${formatTHB(booking.unit_price)}</td><td class="num">${formatTHB(booking.subtotal)}</td>
    </tr></tbody>
  </table>
  <div class="summary">
    <div class="summary-row"><span>รวมเป็นเงิน</span><span>฿${formatTHB(booking.subtotal)}</span></div>
    ${booking.apply_vat ? `<div class="summary-row"><span>VAT ${booking.vat_rate}%</span><span>฿${formatTHB(booking.vat_amount)}</span></div>` : ''}
    <div class="summary-row summary-total"><span>ยอดรวมทั้งสิ้น</span><span>฿${formatTHB(booking.total_amount)}</span></div>
    ${!booking.wht_exempt && booking.wht_amount > 0 ? `<div class="summary-row"><span>หัก ณ ที่จ่าย (${booking.wht_rate}%)</span><span>-฿${formatTHB(booking.wht_amount)}</span></div>` : ''}
    <div class="summary-row" style="font-weight:700;"><span>ยอดสุทธิที่ต้องโอน</span><span>฿${formatTHB(booking.net_payable)}</span></div>
  </div>
  ${s.bank_account_number ? `<div class="bank-box"><strong>ข้อมูลบัญชีรับโอน:</strong> ${escapeHtml(s.bank_name || '-')} ${s.bank_branch ? `(สาขา ${escapeHtml(s.bank_branch)})` : ''} · ชื่อบัญชี: ${escapeHtml(s.bank_account_name || '-')} · เลขที่บัญชี: <strong>${escapeHtml(s.bank_account_number)}</strong></div>` : ''}
  <div class="terms"><strong>หมายเหตุ:</strong><br>${termsHtml}</div>
  <div class="sig-row"><div class="sig-box">${s.authorized_signature_url ? `<img src="${escapeHtml(s.authorized_signature_url)}" class="sig-img" alt="Signature"><br>` : '<div style="height:48px;"></div>'}<div style="border-top:1px solid #9ca3af;padding-top:6px;"><strong>${escapeHtml(s.authorized_signer_name || s.company_name_th || 'ผู้มีอำนาจลงนาม')}</strong><br><span>${escapeHtml(s.authorized_signer_title || 'ผู้มีอำนาจลงนาม')}</span></div></div></div>
</div></body></html>`;

        const win = window.open('', '_blank', 'width=900,height=800');
        if (win) {
            win.document.open();
            win.document.write(html);
            win.document.close();
        }
    }

    // ---- Printable Official Thai Receipt PDF (Available ONLY after Campaign Status is Confirmed) ----
    function openReceiptPrint(booking) {
        if (!booking) return;
        if (getCustomerCampaignStatus(booking).key !== 'confirmed') return;
        const s = state.settings;
        const docs = Array.isArray(booking.documents) ? booking.documents : [];
        const receiptDoc = docs.find(d => d.doc_type === 'receipt_full' || d.doc_type === 'receipt_remaining' || d.doc_type === 'receipt_deposit');
        const docNumber = (receiptDoc && receiptDoc.doc_number) || `RC-${booking.booking_code}`;
        const issueDate = (receiptDoc && receiptDoc.issue_date) || toISO(new Date());
        const cust = booking.customer || {};
        const accent = s.doc_accent_color || '#222222';
        const isVAT = Boolean(booking.apply_vat);
        const titleTH = isVAT ? 'ใบเสร็จรับเงิน / ใบกำกับภาษี' : 'ใบเสร็จรับเงิน';
        const titleEN = isVAT ? 'RECEIPT / TAX INVOICE' : 'OFFICIAL RECEIPT';

        const subtotal = Number(receiptDoc?.amount_subtotal ?? booking.subtotal) || 0;
        const vatAmount = Number(receiptDoc?.amount_vat ?? booking.vat_amount) || 0;
        const totalAmount = Number(receiptDoc?.amount_total ?? booking.total_amount) || 0;
        const whtAmount = (!booking.wht_exempt && Number(booking.wht_rate) > 0)
            ? (Number(receiptDoc?.amount_wht ?? booking.wht_credited_amount ?? booking.wht_amount) || 0)
            : 0;
        const netPaid = Number(receiptDoc?.amount_net ?? (booking.paid_amount > 0 ? booking.paid_amount : Math.max(0, totalAmount - whtAmount))) || 0;
        const payments = Array.isArray(booking.payments) ? booking.payments : [];
        const latestPayment = payments[0] || null;

        const html = `<!DOCTYPE html>
<html lang="th"><head><meta charset="UTF-8"><title>${escapeHtml(titleTH)} ${escapeHtml(docNumber)}</title>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{font-family:'IBM Plex Sans Thai',sans-serif;color:#1f2937;margin:0;padding:28px;background:#f3f4f6}
.sheet{max-width:820px;margin:0 auto;background:#fff;padding:36px 40px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.08)}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:2px solid ${accent};padding-bottom:18px;margin-bottom:20px}
.brand-logo{max-height:54px;margin-bottom:8px}.doc-title{font-size:22px;font-weight:700;color:${accent};text-align:right}
.doc-sub{font-size:13px;color:#6b7280;text-align:right}.doc-orig{display:inline-block;margin-top:6px;padding:3px 10px;border-radius:999px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-size:11.5px;font-weight:700}
.meta-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:20px;margin-bottom:20px;font-size:13px;line-height:1.6}
.box{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px}.box-title{font-weight:700;color:${accent};margin-bottom:6px}
table{width:100%;border-collapse:collapse;margin:16px 0;font-size:13px}th{background:${accent};color:#fff;text-align:left;padding:10px 12px}
td{padding:11px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top}.num{text-align:right;white-space:nowrap}
.summary-wrap{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:10px;flex-wrap:wrap}
.baht-words{flex:1;min-width:240px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px 14px;font-size:13px}
.summary{width:320px;margin-left:auto;font-size:13px}.summary-row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f3f4f6}
.summary-total{font-size:16px;font-weight:700;color:${accent};border-top:2px solid ${accent};border-bottom:2px solid ${accent};padding:9px 0;margin-top:6px}
.paid-box{margin-top:18px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:13px 16px;font-size:13px;color:#065f46}
.sig-row{margin-top:34px;display:flex;justify-content:flex-end}
.sig-box{text-align:center;min-width:230px;font-size:12.5px}.sig-img{max-height:60px;margin-bottom:4px}
.print-actions{max-width:820px;margin:0 auto 14px;display:flex;justify-content:flex-end}
.btn-print{background:#065f46;color:#fff;border:none;padding:10px 20px;border-radius:999px;font-family:inherit;font-weight:600;cursor:pointer}
@media print{body{background:#fff;padding:0}.sheet{box-shadow:none;padding:12px}.print-actions{display:none}}
</style></head><body>
<div class="print-actions"><button class="btn-print" onclick="window.print()">🖨️ พิมพ์ / บันทึกใบเสร็จเป็น PDF</button></div>
<div class="sheet">
  <div class="top">
    <div>
      ${s.company_logo_url ? `<img src="${escapeHtml(s.company_logo_url)}" class="brand-logo" alt="Logo">` : ''}
      <div style="font-weight:700;font-size:16px;">${escapeHtml(s.company_name_th || 'บริษัท แบร์ มินิมัม มีเดีย จำกัด')}</div>
      <div style="font-size:12px;color:#4b5563;">${escapeHtml(s.company_name_en || 'Bare Minimum Media Co., Ltd.')}</div>
      ${s.address ? `<div style="font-size:12px;color:#4b5563;margin-top:3px;">${escapeHtml(s.address)}</div>` : ''}
      <div style="font-size:12px;color:#4b5563;">${s.tax_id ? `เลขผู้เสียภาษี: ${escapeHtml(s.tax_id)} (${escapeHtml(s.branch_name || 'สำนักงานใหญ่')}) · ` : ''}${escapeHtml(s.email || 'hello@bareminimum.co.th')}${s.phone ? ` · ${escapeHtml(s.phone)}` : ''}</div>
    </div>
    <div style="text-align:right;">
      <div class="doc-title">${escapeHtml(titleTH)}</div>
      <div class="doc-sub">${escapeHtml(titleEN)}</div>
      <div class="doc-orig">ต้นฉบับ · ORIGINAL (ชำระเงินครบถ้วน)</div>
      <div style="margin-top:8px;font-size:12.5px;line-height:1.6;">
        <div><strong>เลขที่ใบเสร็จ:</strong> ${escapeHtml(docNumber)}</div>
        <div><strong>รหัสแคมเปญ:</strong> ${escapeHtml(booking.booking_code)}</div>
        <div><strong>วันที่ออกเอกสาร:</strong> ${escapeHtml(formatThaiDate(issueDate, false))}</div>
      </div>
    </div>
  </div>
  <div class="meta-grid">
    <div class="box">
      <div class="box-title">ได้รับเงินจาก (ลูกค้า)</div>
      <div><strong>${escapeHtml(cust.company_name || '-')}</strong></div>
      ${cust.tax_id ? `<div>เลขผู้เสียภาษี: ${escapeHtml(cust.tax_id)} (${escapeHtml(cust.branch_name || 'สำนักงานใหญ่')})</div>` : ''}
      ${cust.address ? `<div>ที่อยู่: ${escapeHtml(cust.address)}</div>` : ''}
      <div>ผู้ติดต่อ: ${escapeHtml(cust.contact_person || '-')} · ${escapeHtml(cust.contact_phone || '')} · ${escapeHtml(cust.contact_email || '')}</div>
    </div>
    <div class="box">
      <div class="box-title">รายละเอียดแคมเปญ</div>
      ${booking.campaign_name ? `<div><strong>แคมเปญ:</strong> ${escapeHtml(booking.campaign_name)}</div>` : ''}
      <div><strong>ช่วงออกอากาศ:</strong> ${escapeHtml(formatThaiDate(booking.start_date, true))} – ${escapeHtml(formatThaiDate(booking.end_date, true))} (${booking.weeks_count} สัปดาห์)</div>
      <div><strong>จุดติดตั้ง:</strong> ${escapeHtml((booking.dispenser_names || []).join(', '))}</div>
      <div><strong>สล็อต:</strong> ${booking.slots_per_week} สล็อต/ตู้/สัปดาห์ (รวม ${booking.total_units} หน่วย)</div>
    </div>
  </div>
  <table>
    <thead><tr><th style="width:45px;">#</th><th>รายการ</th><th class="num">จำนวน</th><th class="num">ราคา/หน่วย</th><th class="num">รวม (บาท)</th></tr></thead>
    <tbody><tr>
      <td>1</td>
      <td><strong>${escapeHtml(booking.sku_name || s.default_sku_name)}</strong><div style="font-size:12px;color:#6b7280;margin-top:4px;">${escapeHtml((booking.dispenser_names || []).join(', '))} · ${escapeHtml(formatThaiDate(booking.start_date, true))} – ${escapeHtml(formatThaiDate(booking.end_date, true))}</div></td>
      <td class="num">${booking.total_units}</td><td class="num">${formatTHB(booking.unit_price)}</td><td class="num">${formatTHB(subtotal)}</td>
    </tr></tbody>
  </table>
  <div class="summary-wrap">
    <div class="baht-words">
      <div style="font-size:11.5px;color:#6b7280;margin-bottom:4px;">จำนวนเงินรวมทั้งสิ้น (ตัวอักษร)</div>
      <strong>(${escapeHtml(thaiBahtText(totalAmount))})</strong>
      ${whtAmount > 0 ? `<div style="font-size:12px;color:#4b5563;margin-top:6px;">รับโอนสุทธิ: <strong>(${escapeHtml(thaiBahtText(netPaid))})</strong></div>` : ''}
    </div>
    <div class="summary">
      <div class="summary-row"><span>รวมเป็นเงิน</span><span>฿${formatTHB(subtotal)}</span></div>
      ${isVAT ? `<div class="summary-row"><span>VAT ${booking.vat_rate}%</span><span>฿${formatTHB(vatAmount)}</span></div>` : ''}
      <div class="summary-row summary-total"><span>ยอดรวมทั้งสิ้น</span><span>฿${formatTHB(totalAmount)}</span></div>
      ${whtAmount > 0 ? `<div class="summary-row"><span>หัก ณ ที่จ่าย (${booking.wht_rate || 2}%)</span><span>-฿${formatTHB(whtAmount)}</span></div>` : ''}
      <div class="summary-row" style="font-weight:700;color:#065f46;"><span>ยอดรับชำระสุทธิ</span><span>฿${formatTHB(netPaid)}</span></div>
    </div>
  </div>
  <div class="paid-box">
    <strong>✓ ยืนยันการรับชำระเงินเรียบร้อยแล้ว (Confirmed)</strong>
    <div>ช่องทางการชำระเงิน: โอนเงินเข้าบัญชีธนาคาร ${s.bank_name ? escapeHtml(s.bank_name) : ''}${latestPayment && latestPayment.payment_date ? ` · วันที่โอน: ${escapeHtml(new Date(latestPayment.payment_date).toLocaleString('th-TH'))}` : ''}</div>
  </div>
  <div class="sig-row"><div class="sig-box">${s.authorized_signature_url ? `<img src="${escapeHtml(s.authorized_signature_url)}" class="sig-img" alt="Signature"><br>` : '<div style="height:48px;"></div>'}<div style="border-top:1px solid #9ca3af;padding-top:6px;"><strong>${escapeHtml(s.authorized_signer_name || s.company_name_th || 'ผู้รับเงิน / ผู้มีอำนาจลงนาม')}</strong><br><span>${escapeHtml(s.authorized_signer_title || 'ผู้รับเงิน / ผู้มีอำนาจลงนาม')}</span></div></div></div>
</div></body></html>`;

        const win = window.open('', '_blank', 'width=900,height=820');
        if (win) {
            win.document.open();
            win.document.write(html);
            win.document.close();
        }
    }

    // ---- Render My Campaigns Drawer ----
    function renderMyDrawer() {
        const drawer = document.getElementById('ss-my-drawer');
        const countEl = document.getElementById('ss-my-count');
        if (countEl) countEl.textContent = String(state.myItems.length);
        if (!drawer) return;

        drawer.hidden = !state.showMyDrawer;
        if (!state.showMyDrawer) return;

        const listHtml = state.myItems.length === 0
            ? `<div class="ss-drawer-empty">ยังไม่มีแคมเปญในอุปกรณ์นี้ — เริ่มสร้างใน <strong>Step 1: Campaign Planning</strong> หรือค้นหาแคมเปญเดิมด้านล่าง</div>`
            : `<div class="ss-drawer-list">
                ${state.myItems.map(({ booking: b }) => {
                const isCur = b.booking_code === state.activeCode;
                const hasVideo = b.video_ad_status === 'uploaded' && Boolean(b.video_ad_url);
                const paid = isBookingPaid(b);
                const countdown = getSubmissionCountdown(b);
                const custStatus = getCustomerCampaignStatus(b);
                const isConfirming = state.confirmDeleteCode === b.booking_code;
                const isDeleting = state.deletingCode === b.booking_code;
                return `
                        <div class="ss-drawer-item ${isCur ? 'active' : ''}">
                            <button type="button" class="ss-drawer-item-main" data-ss-select-code="${escapeHtml(b.booking_code)}">
                                <div>
                                    <span class="ss-code-chip">${escapeHtml(b.booking_code)}</span>
                                    <strong>${escapeHtml(b.campaign_name || b.customer?.company_name || 'แคมเปญของคุณ')}</strong>
                                    <div class="ss-drawer-sub">${escapeHtml(formatThaiDate(b.start_date, true))} – ${escapeHtml(formatThaiDate(b.end_date, true))} · ฿${formatTHB(b.total_amount)}</div>
                                </div>
                                <div class="ss-drawer-badges">
                                    ${countdown ? `<span class="ss-pill ${countdown.urgent ? 'pill-deadline-urgent' : 'pill-deadline'}">${escapeHtml(countdown.shortBadge)}</span>` : ''}
                                    <span class="ss-pill ${escapeHtml(custStatus.pillCls)}" ${custStatus.style ? `style="${custStatus.style}"` : ''}>${escapeHtml(custStatus.label)}</span>
                                </div>
                            </button>
                            <div class="ss-drawer-item-actions">
                                ${isConfirming ? `
                                    <span class="ss-drawer-confirm-text">ยืนยันลบแคมเปญนี้?</span>
                                    <button type="button" class="ss-btn-danger-sm" data-ss-confirm-delete="${escapeHtml(b.booking_code)}" ${isDeleting ? 'disabled' : ''}>
                                        ${isDeleting ? 'กำลังลบ...' : 'ยืนยันลบ'}
                                    </button>
                                    <button type="button" class="ss-btn-ghost-sm" data-ss-cancel-delete>ยกเลิก</button>
                                ` : `
                                    ${b.slot_status !== 'cancelled' ? `
                                        <button type="button" class="ss-btn-ghost-sm" data-ss-edit-code="${escapeHtml(b.booking_code)}" title="แก้ไขแคมเปญ">
                                            <i class="fas fa-pen"></i> แก้ไข
                                        </button>
                                    ` : ''}
                                    ${!paid ? `
                                        <button type="button" class="ss-btn-danger-ghost-sm" data-ss-ask-delete="${escapeHtml(b.booking_code)}" title="ลบแคมเปญนี้">
                                            <i class="fas fa-trash-alt"></i> ลบ
                                        </button>
                                    ` : `
                                        <button type="button" class="ss-btn-ghost-sm" disabled title="แคมเปญนี้ชำระเงินแล้ว กรุณาติดต่อทีมงานหากต้องการยกเลิก">
                                            <i class="fas fa-lock"></i> ชำระแล้ว
                                        </button>
                                    `}
                                `}
                            </div>
                        </div>
                    `;
            }).join('')}
               </div>`;

        drawer.innerHTML = `
            <div class="ss-drawer-inner">
                <div class="ss-drawer-head">
                    <strong>แคมเปญของคุณ (${state.myItems.length})</strong>
                    <button type="button" class="btn btn-primary btn-sm" id="ss-start-new-btn">
                        <i class="fas fa-plus"></i> จองแคมเปญใหม่
                    </button>
                </div>
                ${listHtml}
                <div class="ss-lookup-compact">
                    <span><i class="fas fa-link"></i> ลืมรหัสจอง ? ส่ง Campaign Link ไปที่อีเมล:</span>
                    <input type="email" id="ss-magic-email" class="ss-input ss-input-sm" placeholder="กรอกอีเมลที่ใช้ตอนจอง" value="${escapeHtml(state.magicEmail)}">
                    <button type="button" id="ss-magic-btn" class="btn btn-primary btn-sm" ${state.sendingMagic ? 'disabled' : ''}>${state.sendingMagic ? 'กำลังส่ง...' : 'ส่ง Campaign Link'}</button>
                </div>
                ${state.magicSuccess ? `<div style="color:#065f46;font-size:0.82rem;font-weight:600;margin-top:0.4rem;"><i class="fas fa-check-circle"></i> ${escapeHtml(state.magicSuccess)}</div>` : ''}
                ${state.magicError ? `<div class="ss-inline-error">${escapeHtml(state.magicError)}</div>` : ''}
                <div class="ss-lookup-compact" style="margin-top:0.55rem;">
                    <span>หรือเปิดทันทีด้วยรหัสจอง + อีเมล:</span>
                    <input type="text" id="ss-lookup-code" class="ss-input ss-input-sm" placeholder="รหัสจอง (เช่น BM2612-0001)" value="${escapeHtml(state.lookupCode)}">
                    <input type="email" id="ss-lookup-email" class="ss-input ss-input-sm" placeholder="อีเมลที่ใช้จอง" value="${escapeHtml(state.lookupEmail)}">
                    <button type="button" id="ss-lookup-btn" class="btn btn-secondary btn-sm" ${state.lookingUp ? 'disabled' : ''}>${state.lookingUp ? 'กำลังค้นหา...' : 'เปิดดู'}</button>
                </div>
                ${state.lookupError ? `<div class="ss-inline-error">${escapeHtml(state.lookupError)}</div>` : ''}
            </div>
        `;

        drawer.querySelectorAll('[data-ss-select-code]').forEach(btn => {
            btn.addEventListener('click', () => selectCampaign(btn.getAttribute('data-ss-select-code')));
        });
        drawer.querySelectorAll('[data-ss-edit-code]').forEach(btn => {
            btn.addEventListener('click', () => startEditCampaign(btn.getAttribute('data-ss-edit-code')));
        });
        drawer.querySelectorAll('[data-ss-ask-delete]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.confirmDeleteCode = btn.getAttribute('data-ss-ask-delete');
                renderMyDrawer();
            });
        });
        drawer.querySelectorAll('[data-ss-cancel-delete]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.confirmDeleteCode = '';
                renderMyDrawer();
            });
        });
        drawer.querySelectorAll('[data-ss-confirm-delete]').forEach(btn => {
            btn.addEventListener('click', () => handleDeleteCampaign(btn.getAttribute('data-ss-confirm-delete')));
        });
        const newBtn = drawer.querySelector('#ss-start-new-btn');
        if (newBtn) newBtn.addEventListener('click', startNewCampaign);
        const mEmail = drawer.querySelector('#ss-magic-email');
        const mBtn = drawer.querySelector('#ss-magic-btn');
        if (mEmail) mEmail.addEventListener('input', e => { state.magicEmail = e.target.value; });
        if (mBtn) mBtn.addEventListener('click', handleSendMagicLinkEmail);
        const lCode = drawer.querySelector('#ss-lookup-code');
        const lEmail = drawer.querySelector('#ss-lookup-email');
        const lBtn = drawer.querySelector('#ss-lookup-btn');
        if (lCode) lCode.addEventListener('input', e => { state.lookupCode = e.target.value; });
        if (lEmail) lEmail.addEventListener('input', e => { state.lookupEmail = e.target.value; });
        if (lBtn) lBtn.addEventListener('click', handleLookup);
    }

    // ---- Shared Campaign Top Strip for Steps 2–4 ----
    function renderActiveCampaignBanner(b) {
        const activeItem = getActiveItem();
        const magicUrl = buildLocalMagicLink(activeItem);
        const paid = isBookingPaid(b);
        const countdown = getSubmissionCountdown(b);
        const isConfirming = state.confirmDeleteCode === b.booking_code;
        const isDeleting = state.deletingCode === b.booking_code;
        return `
            <div class="ss-active-strip">
                <div class="ss-active-strip-info">
                    <span class="ss-code-chip ss-code-lg">${escapeHtml(b.booking_code)}</span>
                    <div>
                        <strong>${escapeHtml(b.campaign_name || b.customer?.company_name || 'แคมเปญของคุณ')}</strong>
                        <div class="ss-active-strip-meta">
                            จ. ${escapeHtml(formatThaiDate(b.start_date, true))} – อา. ${escapeHtml(formatThaiDate(b.end_date, true))}
                            (${b.weeks_count} สัปดาห์ · ${(b.dispenser_names || []).length} ตู้) ·
                            ยอดรวม <strong>฿${formatTHB(b.total_amount)}</strong>
                        </div>
                    </div>
                </div>
                <div class="ss-active-strip-actions" style="display:flex;gap:0.45rem;flex-wrap:wrap;">
                    ${magicUrl ? `
                    <button type="button" class="ss-btn-ghost" data-ss-copy-magic="${escapeHtml(magicUrl)}" title="คัดลอกลิงก์ส่วนตัวเพื่อเปิดดูจากเครื่องอื่นโดยไม่ต้องล็อกอิน">
                        <i class="fas fa-link"></i> คัดลอก Campaign Link
                    </button>` : ''}
                    <button type="button" class="ss-btn-ghost" id="ss-print-quotation-btn">
                        <i class="fas fa-file-pdf"></i> ใบเสนอราคา (PDF)
                    </button>
                    ${getCustomerCampaignStatus(b).key === 'confirmed' ? `
                    <button type="button" class="ss-btn-ghost" data-ss-print-receipt style="border-color:#a7f3d0;background:#ecfdf5;color:#065f46;">
                        <i class="fas fa-receipt"></i> ใบเสร็จรับเงิน (PDF)
                    </button>` : ''}
                    ${b.slot_status !== 'cancelled' ? `
                    <button type="button" class="ss-btn-ghost" data-ss-edit-code="${escapeHtml(b.booking_code)}" title="${paid ? 'แก้ไขชื่อแคมเปญและข้อมูลผู้ติดต่อ' : 'แก้ไขตู้ สัปดาห์ และข้อมูลแคมเปญ'}">
                        <i class="fas fa-pen"></i> แก้ไขแคมเปญ
                    </button>` : ''}
                    ${!paid ? `
                    <button type="button" class="ss-btn-danger-ghost" data-ss-ask-delete="${escapeHtml(b.booking_code)}" title="ลบแคมเปญนี้">
                        <i class="fas fa-trash-alt"></i> ลบแคมเปญ
                    </button>` : ''}
                </div>
            </div>
            ${countdown ? `
                <div class="ss-deadline-bar ${countdown.urgent ? 'is-urgent' : ''}">
                    <div class="ss-deadline-main">
                        <span class="ss-deadline-badge">${escapeHtml(countdown.shortBadge)}</span>
                        <div>
                            <strong>${escapeHtml(countdown.label)}</strong>
                            <span>(ภายในวันที่ ${escapeHtml(formatThaiDate(countdown.deadlineISO, false))}) · ยังขาด: <strong>${escapeHtml(countdown.missingText)}</strong></span>
                        </div>
                    </div>
                    <div class="ss-deadline-note">กรุณาส่งให้ครบภายในกำหนดเพื่อส่งตรวจแคมเปญ</div>
                </div>
            ` : ''}
            ${isConfirming ? `
                <div class="ss-delete-confirm-bar">
                    <div>
                        <i class="fas fa-exclamation-triangle"></i>
                        <strong>ยืนยันการลบแคมเปญ ${escapeHtml(b.booking_code)}?</strong>
                        <span>สล็อตที่จองไว้และใบเสนอราคาของแคมเปญนี้จะถูกลบออกจากระบบทันที</span>
                    </div>
                    <div class="ss-delete-confirm-actions">
                        <button type="button" class="ss-btn-ghost" data-ss-cancel-delete>ยกเลิก</button>
                        <button type="button" class="ss-btn-danger" data-ss-confirm-delete="${escapeHtml(b.booking_code)}" ${isDeleting ? 'disabled' : ''}>
                            ${isDeleting ? 'กำลังลบ...' : '<i class="fas fa-trash-alt"></i> ยืนยันลบแคมเปญ'}
                        </button>
                    </div>
                </div>
            ` : ''}
        `;
    }

    // ---- STEP 1: CAMPAIGN PLANNING ----
    function renderStep1() {
        const weeks = getCalendarWeeks();
        const selectedWeeks = getSelectedWeeksList();
        const capIssues = getSelectionCapacityIssues();
        const fin = computeFinancials();
        const minDispOk = state.selectedDispenserIds.length >= state.minDispensers;
        const effectiveEnd = state.selectedEndMonday || state.selectedStartMonday;

        // Dispenser selection pills
        const dispChipsHtml = state.dispensers.map(m => {
            const picked = state.selectedDispenserIds.includes(m.id);
            return `
                <button type="button" class="ss-disp-pill ${picked ? 'selected' : ''}" data-ss-toggle-disp="${escapeHtml(m.id)}">
                    <i class="${picked ? 'fas fa-check-circle' : 'far fa-circle'}"></i>
                    <span>${escapeHtml(m.name)}</span>
                </button>
            `;
        }).join('');

        // Clean 6-week Slot Availability Table (click any week directly to select!)
        const headCols = weeks.map(wk => {
            const selectable = isWeekSelectable(wk.start);
            const isStart = state.selectedStartMonday === wk.start;
            const isEnd = Boolean(state.selectedStartMonday) && effectiveEnd === wk.start;
            const inRange = Boolean(state.selectedStartMonday) && wk.start >= state.selectedStartMonday && wk.start <= effectiveEnd;
            const isPast = wk.start < state.currentMonday;
            const isTooSoon = !isPast && wk.start < (state.minStartMonday || defaultMinStartMondayISO);

            return `
                <th class="ss-simple-wk-th ${inRange ? 'in-range' : ''} ${isStart || isEnd ? 'is-edge' : ''} ${isPast || isTooSoon ? 'is-past' : ''}">
                    <button type="button" class="ss-wk-head-btn" data-ss-pick-week="${escapeHtml(wk.start)}" ${selectable ? '' : 'disabled'}>
                        <span class="ss-wk-head-main">จ. ${escapeHtml(formatThaiDate(wk.start, true))}</span>
                        <span class="ss-wk-head-sub">– อา. ${escapeHtml(formatThaiDate(wk.end, true))}</span>
                        ${inRange ? `<span class="ss-wk-picked-tag">${isStart && isEnd ? 'เลือกแล้ว' : isStart ? 'เริ่ม' : isEnd ? 'สิ้นสุด' : 'เลือกแล้ว'}</span>` : ''}
                    </button>
                </th>
            `;
        }).join('');

        const bodyRows = state.dispensers.map(m => {
            const pickedMachine = state.selectedDispenserIds.includes(m.id);
            const cells = weeks.map(wk => {
                const isFull = isMachineWeekUnavailable(m.id, wk.start);
                const isPast = wk.start < state.currentMonday;
                const isTooSoon = !isPast && wk.start < (state.minStartMonday || defaultMinStartMondayISO);
                const inRange = pickedMachine && Boolean(state.selectedStartMonday) && wk.start >= state.selectedStartMonday && wk.start <= effectiveEnd;
                const ownBookings = myBookingsForMachineWeek(m.id, wk.start);
                const selectable = isWeekSelectable(wk.start);
                const capCls = isFull ? 'cap-full' : 'cap-ok';

                const ownTags = ownBookings.map(b => `
                    <span class="ss-own-chip" data-ss-jump-code="${escapeHtml(b.booking_code)}" title="คลิกเพื่อจัดการแคมเปญของคุณ">
                        ★ แคมเปญของคุณ (${escapeHtml(b.booking_code)})
                    </span>
                `).join('');

                return `
                    <td class="ss-simple-cell ${inRange ? 'in-range' : ''} ${isFull ? 'is-full' : ''} ${isPast || isTooSoon ? 'is-past' : ''} ${selectable ? 'is-clickable' : ''}"
                        ${selectable ? `data-ss-pick-week="${escapeHtml(wk.start)}"` : ''}>
                        <span class="ss-cap-badge ${capCls}">
                            ${isPast ? 'ผ่านแล้ว' : isTooSoon ? `ล่วงหน้า ${state.advanceBookingDays} วัน` : (isFull ? 'เต็ม' : 'ว่าง')}
                        </span>
                        ${ownTags}
                    </td>
                `;
            }).join('');

            return `
                <tr class="${pickedMachine ? '' : 'is-dimmed'}">
                    <td class="ss-simple-sticky">
                        <strong>${escapeHtml(m.name)}</strong>
                        <small>${escapeHtml(m.location_type || '')}</small>
                    </td>
                    ${cells}
                </tr>
            `;
        }).join('');

        const f = state.form;
        const editingItem = state.editingCode
            ? state.myItems.find(it => it.booking.booking_code === state.editingCode)
            : null;
        const editingBooking = editingItem ? editingItem.booking : null;
        const isEditing = Boolean(editingBooking);
        const isEditingPaid = isEditing && isBookingPaid(editingBooking);
        const isConfirmingEditDelete = isEditing && state.confirmDeleteCode === editingBooking.booking_code;
        const isDeletingEdit = isEditing && state.deletingCode === editingBooking.booking_code;
        const canSubmit = isEditingPaid
            ? !state.submittingBooking
            : (minDispOk && selectedWeeks.length > 0 && capIssues.length === 0 && !state.submittingBooking);
        const step1IntroDesc = isEditingPaid
            ? 'แคมเปญนี้ชำระเงินแล้ว ตู้และวันออกอากาศถูกล็อคไว้แล้ว คุณสามารถแก้ไขข้อมูลแบรนด์ แคมเปญ และข้อมูลติดต่อด้านล่างได้'
            : `กรุณาจองล่วงหน้าและส่งหลักฐานการชำระเงินพร้อมวิดีโอโฆษณาอย่างน้อย <strong>${state.submissionDeadlineDays} วันก่อนวันเริ่มแคมเปญ</strong> (ใบเสนอราคา/ใบแจ้งหนี้มีอายุ ${state.submissionDeadlineDays} วัน)`;

        return `
            ${isEditing ? `
                <div class="ss-edit-mode-bar">
                    <div>
                        <span class="ss-code-chip ss-code-lg">${escapeHtml(editingBooking.booking_code)}</span>
                        <strong>กำลังแก้ไขแคมเปญ</strong>
                        <span>${isEditingPaid
                    ? 'ชำระเงินแล้ว — แก้ไขได้เฉพาะข้อมูลแคมเปญและผู้ติดต่อ'
                    : 'คุณสามารถแก้ไขตู้ ช่วงสัปดาห์ ประเภทผู้ซื้อ และข้อมูลแคมเปญได้ทั้งหมด'}</span>
                    </div>
                    <div class="ss-edit-mode-actions">
                        <button type="button" class="ss-btn-ghost" id="ss-cancel-edit-btn">ยกเลิกการแก้ไข</button>
                        ${!isEditingPaid ? `
                            <button type="button" class="ss-btn-danger-ghost" data-ss-ask-delete="${escapeHtml(editingBooking.booking_code)}">
                                <i class="fas fa-trash-alt"></i> ลบแคมเปญนี้
                            </button>
                        ` : ''}
                    </div>
                </div>
                ${isConfirmingEditDelete ? `
                    <div class="ss-delete-confirm-bar">
                        <div>
                            <i class="fas fa-exclamation-triangle"></i>
                            <strong>ยืนยันการลบแคมเปญ ${escapeHtml(editingBooking.booking_code)}?</strong>
                            <span>สล็อตที่จองไว้และใบเสนอราคาของแคมเปญนี้จะถูกลบออกจากระบบทันที</span>
                        </div>
                        <div class="ss-delete-confirm-actions">
                            <button type="button" class="ss-btn-ghost" data-ss-cancel-delete>ยกเลิก</button>
                            <button type="button" class="ss-btn-danger" data-ss-confirm-delete="${escapeHtml(editingBooking.booking_code)}" ${isDeletingEdit ? 'disabled' : ''}>
                                ${isDeletingEdit ? 'กำลังลบ...' : '<i class="fas fa-trash-alt"></i> ยืนยันลบแคมเปญ'}
                            </button>
                        </div>
                    </div>
                ` : ''}
            ` : ''}

            <div class="ss-step-intro">
                <span class="ss-step-kicker">${isEditing ? 'Edit Campaign' : 'Step 1: Campaign Planning'}</span>
                <h4>${isEditing ? 'แก้ไขรายละเอียดแคมเปญของคุณ' : 'เลือกตู้และช่วงสัปดาห์ที่ต้องการออกอากาศ (จันทร์ – อาทิตย์)'}</h4>
                <p>${step1IntroDesc}</p>
                <p style="margin-top:0.3rem;font-size:0.82rem;color:#9f4c40;font-weight:600;">* สล็อตโฆษณาจะไม่ถูกจองจนกว่าจะหลักฐานชำระเงินเต็มจำนวนและวีดีโอโฆษณาถูกอัพโหลดแล้วเท่านั้น</p>
            </div>

            ${isEditingPaid ? `
                <div class="ss-card-simple ss-locked-schedule-card">
                    <div class="ss-card-simple-title"><i class="fas fa-lock"></i> ช่วงเวลาและจุดติดตั้ง (ล็อคหลังชำระเงิน)</div>
                    <div class="ss-locked-schedule-meta">
                        <div><strong>ช่วงออกอากาศ:</strong> จ. ${escapeHtml(formatThaiDate(editingBooking.start_date, true))} – อา. ${escapeHtml(formatThaiDate(editingBooking.end_date, true))} (${editingBooking.weeks_count} สัปดาห์)</div>
                        <div><strong>จุดติดตั้ง:</strong> ${escapeHtml((editingBooking.dispenser_names || []).join(', '))} · ${editingBooking.slots_per_week} สล็อต/ตู้/สัปดาห์</div>
                        <div><strong>ยอดรวม:</strong> ฿${formatTHB(editingBooking.total_amount)} (${editingBooking.wht_exempt ? 'บุคคลธรรมดา' : 'นิติบุคคล'})</div>
                    </div>
                    <div style="font-size:0.8rem;color:#666;margin-top:0.5rem;">หากต้องการเปลี่ยนวันออกอากาศหรือตู้จุดติดตั้งหลังชำระเงินแล้ว กรุณาติดต่อทีมงาน Bare Minimum</div>
                </div>
            ` : `
            <!-- 1A. Dispensers + Slot Calendar -->
            <div class="ss-card-simple">
                <div class="ss-plan-toolbar">
                    <div class="ss-disp-row">
                        <span class="ss-mini-label">ตู้จุดติดตั้ง (ขั้นต่ำ ${state.minDispensers} ตู้):</span>
                        ${dispChipsHtml || '<span class="ss-muted">ยังไม่มีตู้เปิดให้บริการ</span>'}
                    </div>
                    <div class="ss-qty-stepper">
                        <span>สล็อต/ตู้/สัปดาห์</span>
                        <button type="button" class="ss-qty-btn" id="ss-qty-minus">−</button>
                        <strong>${state.slotsPerWeek}</strong>
                        <button type="button" class="ss-qty-btn" id="ss-qty-plus">+</button>
                    </div>
                </div>

                ${state.dispensers.length > 0 && !minDispOk ? `<div class="ss-inline-error" style="margin-bottom:0.65rem;">กรุณาเลือกอย่างน้อย ${state.minDispensers} ตู้</div>` : ''}

                <div class="ss-cal-nav-bar">
                    <span class="ss-cal-guide"><i class="far fa-hand-pointer"></i> คลิกสัปดาห์เริ่มต้น และคลิกสัปดาห์สิ้นสุดบนตาราง</span>
                    <div class="ss-btn-group">
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="-4">← ก่อนหน้า</button>
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="0">สัปดาห์แรกที่จองได้</button>
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="4">ถัดไป →</button>
                    </div>
                </div>

                <div class="ss-calendar-scroll">
                    <table class="ss-simple-table">
                        <thead>
                            <tr>
                                <th class="ss-simple-sticky">ระยะเวลาแคมเปญ</th>
                                ${headCols}
                            </tr>
                        </thead>
                        <tbody>${bodyRows}</tbody>
                    </table>
                </div>

                ${selectedWeeks.length > 0 ? `
                    <div class="ss-picked-banner">
                        <div>
                            <i class="fas fa-check-circle"></i>
                            <strong>ช่วงที่เลือก:</strong> จ. ${escapeHtml(formatThaiDate(selectedWeeks[0].start, true))} – อา. ${escapeHtml(formatThaiDate(selectedWeeks[selectedWeeks.length - 1].end, true))}
                            (<strong>${fin.weeksCount} สัปดาห์</strong> × <strong>${fin.dispCount} ตู้</strong> × <strong>${fin.slots} สล็อต</strong>)
                        </div>
                        <button type="button" class="ss-clear-link" id="ss-clear-weeks">ล้างวันที่</button>
                    </div>
                ` : `
                    <div class="ss-picked-hint">👆 กรุณาคลิกเลือกอย่างน้อย 1 สัปดาห์บนตารางด้านบนเพื่อคำนวณราคา</div>
                `}
                ${capIssues.length > 0 ? `<div class="ss-inline-error">⚠️ สล็อตไม่พอ: ${escapeHtml(capIssues.join(' | '))}</div>` : ''}
            </div>
            `}

            <!-- 1B. Customer Type Selector + Required Brand/Campaign & Dynamic Form -->
            <div class="ss-card-simple" style="margin-top: 1rem;">
                <div class="ss-card-simple-title">ข้อมูลสำหรับออกใบเสนอราคา</div>

                <div style="margin-bottom: 1rem;">
                    <span class="ss-mini-label" style="display:block;margin-bottom:0.45rem;">เลือกประเภทผู้ซื้อ * ${isEditingPaid ? '<small style="color:#666;font-weight:500;">(ล็อคหลังชำระเงิน)</small>' : ''}</span>
                    <div class="ss-pay-type-pills" style="margin-bottom: 0;">
                        <button type="button" class="ss-type-pill ${!state.showCorporateFields ? 'active' : ''}" data-ss-cust-type="individual" ${isEditingPaid ? 'disabled' : ''}>
                            บุคคลธรรมดา
                        </button>
                        <button type="button" class="ss-type-pill ${state.showCorporateFields ? 'active' : ''}" data-ss-cust-type="corporate" ${isEditingPaid ? 'disabled' : ''}>
                            นิติบุคคล
                        </button>
                    </div>
                </div>

                <div class="ss-form-grid" style="margin-bottom: 0.75rem;">
                    <div class="ss-field">
                        <label>${state.showCorporateFields ? 'ชื่อแบรนด์ *' : 'ชื่อแบรนด์ (ไม่บังคับ)'}</label>
                        <input type="text" class="ss-input" data-ss-field="brand_name" placeholder="เช่น ชื่อแบรนด์สินค้า" value="${escapeHtml(f.brand_name)}">
                    </div>
                    <div class="ss-field">
                        <label>ชื่อแคมเปญ *</label>
                        <input type="text" class="ss-input" data-ss-field="campaign_name" placeholder="เช่น Summer Campaign" value="${escapeHtml(f.campaign_name)}">
                    </div>
                </div>

                ${state.showCorporateFields ? `
                    <div class="ss-form-grid">
                        <div class="ss-field">
                            <label>ชื่อบริษัท (ตามหนังสือรับรอง) *</label>
                            <input type="text" class="ss-input" data-ss-field="company_name" placeholder="เช่น บริษัท เอบีซี จำกัด" value="${escapeHtml(f.company_name)}">
                        </div>
                        <div class="ss-field">
                            <label>เลขประจำตัวผู้เสียภาษี 13 หลัก *</label>
                            <input type="text" class="ss-input" data-ss-field="tax_id" placeholder="01055XXXXXXXX" value="${escapeHtml(f.tax_id)}">
                        </div>
                        <div class="ss-field">
                            <label>สาขา</label>
                            <input type="text" class="ss-input" data-ss-field="branch_name" placeholder="สำนักงานใหญ่" value="${escapeHtml(f.branch_name)}">
                        </div>
                        <div class="ss-field">
                            <label>ชื่อผู้ติดต่อ *</label>
                            <input type="text" class="ss-input" data-ss-field="contact_person" placeholder="ชื่อ-นามสกุลผู้ประสานงาน" value="${escapeHtml(f.contact_person)}">
                        </div>
                        <div class="ss-field ss-field-full">
                            <label>ที่อยู่บริษัท (สำหรับออกเอกสาร) *</label>
                            <input type="text" class="ss-input" data-ss-field="address" placeholder="ที่อยู่ตามหนังสือรับรองบริษัท" value="${escapeHtml(f.address)}">
                        </div>
                        <div class="ss-field">
                            <label>เบอร์โทรศัพท์ *</label>
                            <input type="tel" class="ss-input" data-ss-field="contact_phone" placeholder="08X-XXX-XXXX" value="${escapeHtml(f.contact_phone)}">
                        </div>
                        <div class="ss-field">
                            <label>อีเมล * <small>(รับรายงานผล &amp; Link เพื่อเปิดดูแคมเปญภายหลัง)</small></label>
                            <input type="email" class="ss-input" data-ss-field="contact_email" placeholder="marketing@company.com" value="${escapeHtml(f.contact_email)}">
                        </div>
                    </div>
                    <div style="margin-top:0.75rem;font-size:0.8rem;color:#9f4c40;font-weight:600;background:#faf0ee;padding:0.6rem 0.85rem;border-radius:10px;">
                        <i class="fas fa-info-circle"></i> นิติบุคคลต้องหักภาษี ณ ที่จ่ายค่าโฆษณา ${fin.whtRate}% และแนบหนังสือรับรอง 50 ทวิ ในขั้นตอนชำระเงิน
                    </div>
                ` : `
                    <div class="ss-form-grid">
                        <div class="ss-field">
                            <label>ชื่อ-นามสกุลผู้ติดต่อ *</label>
                            <input type="text" class="ss-input" data-ss-field="contact_person" placeholder="ชื่อ-นามสกุล" value="${escapeHtml(f.contact_person)}">
                        </div>
                        <div class="ss-field">
                            <label>เบอร์โทรศัพท์ *</label>
                            <input type="tel" class="ss-input" data-ss-field="contact_phone" placeholder="08X-XXX-XXXX" value="${escapeHtml(f.contact_phone)}">
                        </div>
                        <div class="ss-field ss-field-full">
                            <label>อีเมล * <small>(ใช้รับรายงานผล &amp; Link เพื่อเปิดดูแคมเปญภายหลัง)</small></label>
                            <input type="email" class="ss-input" data-ss-field="contact_email" placeholder="you@email.com" value="${escapeHtml(f.contact_email)}">
                        </div>
                    </div>
                `}
            </div>

            <!-- 1C. Clear Price Summary & Primary CTA (Full Payment Only) -->
            <div class="ss-checkout-bar">
                <div class="ss-checkout-left">
                    <div class="ss-checkout-math">
                        ${isEditingPaid
                ? `ยอดชำระแล้ว ฿${formatTHB(editingBooking.total_amount)} (${editingBooking.weeks_count} สัปดาห์ · ${(editingBooking.dispenser_names || []).length} ตู้)`
                : fin.totalUnits > 0
                    ? `${fin.dispCount} ตู้ × ${fin.weeksCount} สัปดาห์ × ${fin.slots} สล็อต × ฿${formatTHB(fin.unitPrice)}${!fin.whtExempt && fin.whtAmount > 0 ? ` (−หัก ณ ที่จ่าย ฿${formatTHB(fin.whtAmount)})` : ''}`
                    : `ราคา ฿${formatTHB(fin.unitPrice)} / สัปดาห์ / จอ (ขั้นต่ำ ${state.minDispensers} ตู้)`}
                        <span class="ss-free-tag"><i class="fab fa-line"></i> ฟรี! โปรโมทบน LINE OA</span>
                    </div>
                </div>
                <div class="ss-checkout-right">
                    <div class="ss-checkout-total">
                        <span>${isEditingPaid ? 'ยอดรวมแคมเปญ' : 'ยอดชำระเต็มจำนวน'}</span>
                        <strong>฿${formatTHB(isEditingPaid ? editingBooking.net_payable : fin.netPayable)}</strong>
                    </div>
                    <button type="button" class="btn btn-secondary" id="ss-submit-step1-btn" ${canSubmit ? '' : 'disabled'}>
                        ${state.submittingBooking
                ? (isEditing ? 'กำลังบันทึกการแก้ไข...' : 'กำลังจองสล็อต...')
                : (isEditing ? 'บันทึกการแก้ไขแคมเปญ →' : 'จองสล็อตและรับใบเสนอราคา →')}
                    </button>
                </div>
            </div>
        `;
    }

    // ---- STEP 2: PAYMENT ----
    function renderStep2() {
        const item = getActiveItem();
        if (!item) {
            return renderNeedBookingGuard(2, 'Step 2: Payment', 'กรุณาเลือกตู้และสัปดาห์ใน Step 1 ก่อน เพื่อสร้างรหัสจองและรับยอดชำระเงิน');
        }
        const b = item.booking;
        const s = state.settings;
        const payments = Array.isArray(b.payments) ? b.payments : [];
        const hasPaidAny = b.payment_status === 'paid' || b.payment_status === 'deposit';

        return `
            ${renderActiveCampaignBanner(b)}

            <div class="ss-step-intro">
                <span class="ss-step-kicker">Step 2: Payment</span>
                <h4>ชำระเงินเพื่อเตรียมล็อคโควตาสล็อตและปล่อยโฆษณา</h4>
                <p>กรุณาอัปโหลดวิดีโอแนวตั้ง 15 วินาที พร้อมแนบหลักฐานการชำระเงินอย่างน้อย <strong>7 วันก่อนวันเริ่มแคมเปญ</strong> และไม่เกิน <strong>7 วันหลังจอง</strong></p>
            </div>

            ${b.slot_status === 'cancelled' ? `
                <div class="ss-guard-box" style="border-color:#fecaca;background:#fef2f2;">
                    <span class="ss-step-kicker" style="color:#b91c1c;">ใบเสนอราคาถูกยกเลิก</span>
                    <h4 style="color:#991b1b;">
                        ${(b.cancel_reason === 'expired_incomplete' || b.cancel_reason === 'expired_unpaid')
                    ? 'เกินกำหนดส่งหลักฐานการชำระเงินและวิดีโอภายใน 7 วัน (หรือเลยกำหนด 7 วันก่อนวันเริ่มแคมเปญ) — ใบเสนอราคานี้ถูกยกเลิกอัตโนมัติแล้ว'
                    : b.cancel_reason === 'slot_full'
                        ? 'สล็อตในช่วงเวลาที่เลือกเต็มแล้วจากการจองของลูกค้ารายอื่น'
                        : b.cancel_reason === 'admin_cancelled'
                            ? 'แคมเปญนี้ถูกยกเลิกโดยทีมงาน Bare Minimum'
                            : 'แคมเปญนี้ถูกยกเลิกแล้ว'}
                    </h4>
                    <p>${b.cancel_reason === 'admin_cancelled'
                    ? 'กรุณาติดต่อทีมงานที่ <a href="mailto:hello@bareminimum.co.th" style="color:#991b1b;font-weight:700;">hello@bareminimum.co.th</a> เพื่อสอบถามข้อมูลเพิ่มเติม หรือสามารถจองสล็อตใหม่ด้านล่างได้ทันที'
                    : 'สล็อตที่เลือกไว้ก่อนหน้าถูกยกเลิกออกจากระบบแล้ว กรุณาจองสล็อตใหม่เพื่อเริ่มแคมเปญ'}</p>
                    <div class="ss-guard-actions">
                        <button type="button" class="btn btn-primary btn-sm" id="ss-rebook-cancelled-btn">
                            <i class="fas fa-calendar-plus"></i> จองสล็อตใหม่ (Step 1)
                        </button>
                    </div>
                </div>
            ` : `
            <div class="ss-two-col">
                <!-- Left: Bank Transfer Box -->
                <div class="ss-bank-panel">
                    <div class="ss-bank-heading"><i class="fas fa-university"></i> ข้อมูลบัญชีสำหรับโอนเงิน</div>
                    ${s.bank_account_number ? `
                        <div class="ss-bank-detail-list">
                            <div><span>ธนาคาร</span><strong>${escapeHtml(s.bank_name || '-')} ${s.bank_branch ? `(สาขา ${escapeHtml(s.bank_branch)})` : ''}</strong></div>
                            <div><span>ชื่อบัญชี</span><strong>${escapeHtml(s.bank_account_name || '-')}</strong></div>
                            <div class="ss-bank-acc-box">
                                <div>
                                    <span>เลขที่บัญชี</span>
                                    <strong class="ss-bank-acc-num">${escapeHtml(s.bank_account_number)}</strong>
                                </div>
                                <button type="button" class="ss-copy-btn" data-ss-copy="${escapeHtml(s.bank_account_number)}">
                                    <i class="far fa-copy"></i> คัดลอก
                                </button>
                            </div>
                        </div>
                    ` : `<p style="font-size:0.86rem;color:rgba(246,244,240,0.85);">กรุณาติดต่อทีมงานที่ hello@bareminimum.co.th เพื่อขอเลขที่บัญชีโอนเงิน</p>`}

                    <div class="ss-money-overview">
                        <div><span>ยอดรวมแคมเปญ</span><strong>฿${formatTHB(b.total_amount)}</strong></div>
                        <div><span>ชำระแล้ว</span><strong style="color:#6ee7b7;">฿${formatTHB(b.settled_amount)}</strong></div>
                        <div><span>ยอดคงเหลือ</span><strong style="color:#F6D365;">฿${formatTHB(b.remaining_balance)}</strong></div>
                    </div>

                    <div class="ss-save-code-box">
                        <i class="fas fa-bookmark"></i> เก็บรหัส <strong>${escapeHtml(b.booking_code)}</strong> คู่กับอีเมล <strong>${escapeHtml(b.customer?.contact_email || '')}</strong> ไว้กลับมาตรวจสอบได้ทุกเมื่อ
                    </div>
                </div>

                <!-- Right: Slip Upload Form -->
                <div class="ss-card-simple">
                    ${(getCustomerCampaignStatus(b).key !== 'confirmed' && (b.payment_status !== 'paid' || state.editingPaymentId > 0)) ? `
                        <div class="ss-card-simple-title">${state.editingPaymentId > 0 ? 'แก้ไขหลักฐานการชำระเงิน' : (b.payment_status === 'deposit' ? 'แนบหลักฐานการชำระเงินส่วนที่เหลือ' : 'แนบหลักฐานการชำระเงินเต็มจำนวน')}</div>

                        <div class="ss-upload-hero">
                            ${state.paySlipURL
                    ? `<div class="ss-upload-done"><i class="fas fa-check-circle"></i> แนบหลักฐานการชำระเงินแล้ว: <a href="${escapeHtml(state.paySlipURL)}" target="_blank" rel="noopener noreferrer">${escapeHtml(state.paySlipName || 'ดูหลักฐานการชำระเงิน')}</a></div>`
                    : `<div class="ss-upload-prompt">1. อัปโหลดหลักฐานการชำระเงิน (JPG / PNG / PDF) *</div>`}
                            <label class="ss-upload-cta">
                                <i class="fas fa-cloud-upload-alt"></i> ${state.uploadingSlip ? 'กำลังอัปโหลด...' : (state.paySlipURL ? 'เปลี่ยนไฟล์หลักฐานการชำระเงิน' : 'เลือกไฟล์หลักฐานการชำระเงิน')}
                                <input type="file" id="ss-slip-file" accept=".jpg,.jpeg,.png,.webp,.pdf" hidden ${state.uploadingSlip ? 'disabled' : ''}>
                            </label>
                        </div>

                        ${!b.wht_exempt ? `
                        <div class="ss-upload-hero" style="margin-top: 0.75rem;">
                            ${state.payWHTDocURL
                        ? `<div class="ss-upload-done"><i class="fas fa-check-circle"></i> แนบ 50 ทวิ แล้ว: <a href="${escapeHtml(state.payWHTDocURL)}" target="_blank" rel="noopener noreferrer">${escapeHtml(state.payWHTDocName || 'ดูไฟล์ 50 ทวิ')}</a></div>`
                        : `<div class="ss-upload-prompt">2. อัปโหลดหนังสือรับรองหัก ณ ที่จ่าย 50 ทวิ (JPG / PNG / PDF) * <small style="display:block;font-weight:500;color:#666;">บังคับแนบสำหรับนิติบุคคล (หัก ณ ที่จ่าย ${b.wht_rate || 2}%)</small></div>`}
                            <label class="ss-upload-cta">
                                <i class="fas fa-file-upload"></i> ${state.uploadingWHT ? 'กำลังอัปโหลด...' : (state.payWHTDocURL ? 'เปลี่ยนไฟล์ 50 ทวิ' : 'เลือกไฟล์หนังสือรับรอง 50 ทวิ')}
                                <input type="file" id="ss-wht-file" accept=".jpg,.jpeg,.png,.webp,.pdf" hidden ${state.uploadingWHT ? 'disabled' : ''}>
                            </label>
                        </div>
                        ` : ''}

                        <div class="ss-form-grid" style="margin-top: 0.85rem;">
                            <div class="ss-field">
                                <label>ยอดเงินโอนตามหลักฐานการชำระเงิน (บาท) *</label>
                                <input type="number" step="0.01" min="0" id="ss-pay-amount" class="ss-input" value="${escapeHtml(state.payAmount)}">
                            </div>
                            <div class="ss-field">
                                <label>วันเวลาที่โอน *</label>
                                <input type="datetime-local" id="ss-pay-datetime" class="ss-input" value="${escapeHtml(state.payDateTime)}">
                            </div>
                            ${!b.wht_exempt ? `
                                <div class="ss-field ss-field-full">
                                    <label>ยอดหัก ณ ที่จ่าย 50 ทวิ (${b.wht_rate || 2}%) (บาท) *</label>
                                    <input type="number" step="0.01" min="0" id="ss-pay-wht" class="ss-input" value="${escapeHtml(state.payWHTAmount)}">
                                </div>
                            ` : ''}
                        </div>

                        <div style="display:flex;gap:0.55rem;margin-top:1rem;">
                            ${state.editingPaymentId > 0 ? `
                                <button type="button" class="ss-btn-ghost" id="ss-cancel-edit-payment-btn">ยกเลิก</button>
                            ` : ''}
                            <button type="button" class="btn btn-primary btn-full" id="ss-submit-payment-btn" ${state.submittingPayment || !state.paySlipURL || (!b.wht_exempt && !state.payWHTDocURL) ? 'disabled' : ''}>
                                ${state.submittingPayment ? 'กำลังบันทึก...' : (state.editingPaymentId > 0 ? 'บันทึกการแก้ไขหลักฐานการชำระเงิน' : 'ส่งหลักฐานการชำระเงิน → ไปขั้นตอนที่ 3')}
                            </button>
                        </div>
                    ` : `
                        <div class="ss-paid-banner">
                            <i class="fas fa-check-circle"></i>
                            ${getCustomerCampaignStatus(b).key === 'confirmed'
                ? 'แคมเปญของคุณได้รับการยืนยัน (Confirmed) เรียบร้อยแล้ว'
                : getCustomerCampaignStatus(b).key === 'pending'
                    ? 'ส่งหลักฐานการชำระเงินและวิดีโอครบแล้ว — สถานะ: Pending (รอทีมงานยืนยัน)'
                    : 'ส่งหลักฐานการชำระเงินแล้ว! ขั้นตอนต่อไป: อัปโหลดวิดีโอโฆษณา 15 วินาทีใน Step 3'}
                        </div>
                        ${getCustomerCampaignStatus(b).key !== 'confirmed' && payments.length > 0 ? `
                            <div style="display:flex;gap:0.5rem;margin-top:0.65rem;flex-wrap:wrap;">
                                <button type="button" class="ss-btn-ghost" id="ss-edit-payment-btn" style="flex:1;">
                                    <i class="fas fa-pen"></i> แก้ไขหลักฐานการชำระเงิน
                                </button>
                                <button type="button" class="ss-btn-danger-ghost" data-ss-ask-delete-payment="${escapeHtml(payments[0].id || 0)}">
                                    <i class="fas fa-trash-alt"></i> ลบหลักฐานการชำระเงิน
                                </button>
                            </div>
                        ` : ''}
                        ${state.confirmDeletePaymentId ? `
                            <div class="ss-delete-confirm-bar" style="margin-top:0.75rem;margin-bottom:0;">
                                <div>
                                    <i class="fas fa-exclamation-triangle"></i>
                                    <strong>ยืนยันลบหลักฐานการชำระเงิน?</strong>
                                    <span>สถานะแคมเปญจะกลับเป็น Waiting for payment จนกว่าจะส่งหลักฐานใหม่</span>
                                </div>
                                <div class="ss-delete-confirm-actions">
                                    <button type="button" class="ss-btn-ghost" id="ss-cancel-delete-payment-btn">ยกเลิก</button>
                                    <button type="button" class="ss-btn-danger" id="ss-confirm-delete-payment-btn" ${state.deletingPayment ? 'disabled' : ''}>
                                        ${state.deletingPayment ? 'กำลังลบ...' : '<i class="fas fa-trash-alt"></i> ยืนยันลบ'}
                                    </button>
                                </div>
                            </div>
                        ` : ''}
                    `}

                    ${payments.length > 0 ? `
                        <div class="ss-payments-history">
                            <div class="ss-history-label">หลักฐานการชำระเงินที่ส่งแล้ว (${payments.length})</div>
                            ${payments.map(p => `
                                <div class="ss-payment-row">
                                    <div>
                                        <strong>฿${formatTHB(p.amount)}</strong> (${escapeHtml(p.payment_type)})
                                        <div class="ss-payment-row-sub">${escapeHtml(new Date(p.payment_date).toLocaleString('th-TH'))}</div>
                                    </div>
                                    ${p.slip_url ? `<a href="${escapeHtml(p.slip_url)}" target="_blank" rel="noopener noreferrer">ดูหลักฐานการชำระเงิน</a>` : ''}
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}

                    ${hasPaidAny ? `
                        <button type="button" class="btn btn-secondary btn-full" style="margin-top: 0.9rem;" data-ss-goto="3">
                            ไปขั้นตอนที่ 3: อัปโหลดวิดีโอโฆษณา →
                        </button>
                    ` : ''}
                </div>
            </div>
            `}
        `;
    }

    // ---- STEP 3: UPLOAD YOUR ADS ----
    function renderStep3() {
        const item = getActiveItem();
        if (!item) {
            return renderNeedBookingGuard(3, 'Step 3: Upload Your Ads', 'กรุณาจองสล็อตใน Step 1 ก่อน เพื่ออัปโหลดวิดีโอโฆษณาสำหรับแคมเปญของคุณ');
        }
        const b = item.booking;
        if (b.slot_status === 'cancelled') {
            return renderStep2();
        }
        const videoReady = b.video_ad_status === 'uploaded' && Boolean(b.video_ad_url);

        return `
            ${renderActiveCampaignBanner(b)}

            <div class="ss-step-intro">
                <span class="ss-step-kicker">Step 3: Upload Your Ads</span>
                <h4>อัพโหลดวีดีโอโฆษณาของคุณ และรอการยืนยันแคมเปญจากทีมงาน Bare Minimum</h4>
                <p>กรุณาอัปโหลดวิดีโอแนวตั้ง 15 วินาที พร้อมแนบหลักฐานการชำระเงินอย่างน้อย <strong>7 วันก่อนวันเริ่มแคมเปญ</strong> และไม่เกิน <strong>7 วันหลังจอง</strong></p>
            </div>

            <div class="ss-two-col">
                <!-- Left: Simple 3-Point Media Spec Guide -->
                <div class="ss-card-simple">
                    <div class="ss-card-simple-title">เช็กลิสต์สเปกวิดีโอ (เข้าใจง่ายใน 3 ข้อ)</div>
                    <div class="ss-spec-cards">
                        <div class="ss-spec-row">
                            <span class="ss-spec-ico"><i class="fas fa-mobile-alt"></i></span>
                            <div>
                                <strong>แนวตั้ง Portrait 9:16 (1080 × 1920 px)</strong>
                                <span>ไฟล์ .MP4 (H.264) ขนาดไม่เกิน 50 MB</span>
                            </div>
                        </div>
                        <div class="ss-spec-row">
                            <span class="ss-spec-ico"><i class="fas fa-volume-mute"></i></span>
                            <div>
                                <strong>ความยาว 15 วินาที · ไม่มีเสียง (Muted)</strong>
                                <span>สื่อสารด้วยภาพและข้อความชัดเจนที่อ่านง่าย</span>
                            </div>
                        </div>
                        <div class="ss-spec-row">
                            <span class="ss-spec-ico"><i class="fas fa-expand-arrows-alt"></i></span>
                            <div>
                                <strong>เว้นพื้นที่ด้านล่าง 25%</strong>
                                <span>อย่าวางโลโก้ ข้อความสำคัญ หรือ QR Code ชิดขอบล่าง (เป็นตำแหน่งปุ่มกดรับผ้าอนามัย)</span>
                            </div>
                        </div>
                    </div>

                    <div style="display:flex;gap:0.55rem;flex-wrap:wrap;margin-top:0.9rem;">
                        <a href="assets/Bare_Minimum_Video_Ad_Specifications.pdf" target="_blank" rel="noopener noreferrer" class="ss-btn-ghost" style="text-decoration:none;display:inline-flex;align-items:center;gap:0.4rem;">
                            <i class="fas fa-file-pdf" style="color:#b91c1c;"></i> ดูข้อกำหนดวิดีโอฉบับเต็ม (PDF)
                        </a>
                    </div>

                    ${state.videoDraftURL ? `
                        <div class="ss-video-preview-wrap" style="margin-top: 1rem;">
                            <video src="${escapeHtml(state.videoDraftURL)}" controls playsinline muted class="ss-video-preview"></video>
                        </div>
                    ` : ''}
                </div>

                <!-- Right: Upload Control -->
                <div class="ss-card-simple">
                    ${getCustomerCampaignStatus(b).key === 'confirmed' ? `
                        <div class="ss-paid-banner">
                            <i class="fas fa-lock"></i>
                            แคมเปญได้รับการยืนยัน (Confirmed) เรียบร้อยแล้ว — ไม่สามารถแก้ไขไฟล์วิดีโอได้ หากต้องการเปลี่ยนแปลงกรุณาติดต่อทีมงาน Bare Minimum
                        </div>
                        ${b.video_ad_notes ? `
                            <div class="ss-field" style="margin-top: 0.9rem;">
                                <label>ข้อความโปรโมชั่นสำหรับประกาศบน LINE OA</label>
                                <div style="padding:0.7rem 0.9rem;border-radius:10px;background:#faf9f7;border:1px solid rgba(34,34,34,0.08);font-size:0.86rem;">${escapeHtml(b.video_ad_notes)}</div>
                            </div>
                        ` : ''}
                        <button type="button" class="btn btn-primary btn-full" style="margin-top: 1rem;" data-ss-goto="4">
                            ดูสถานะแคมเปญ &amp; ใบเสร็จรับเงิน →
                        </button>
                    ` : `
                        ${videoReady ? `
                            <div class="ss-video-status-banner">
                                <i class="fas fa-check-circle"></i>
                                <div>
                                    <strong>อัปโหลดวิดีโอเรียบร้อยแล้ว</strong>
                                    <span>คุณสามารถเปลี่ยนไฟล์วิดีโอหรือแก้ไขข้อความได้จนกว่าทีมงานจะยืนยันแคมเปญ</span>
                                </div>
                            </div>
                        ` : ''}

                        <div class="ss-upload-hero">
                            <div class="ss-upload-prompt">
                                ${state.videoDraftName ? `🎬 ${escapeHtml(state.videoDraftName)}` : 'เลือกไฟล์วิดีโอโฆษณาของคุณ (.mp4 / .mov / .webm)'}
                            </div>
                            <label class="ss-upload-cta">
                                <i class="fas fa-cloud-upload-alt"></i>
                                ${state.uploadingVideo ? 'กำลังอัปโหลดวิดีโอ...' : (state.videoDraftURL ? 'เปลี่ยนไฟล์วิดีโอใหม่' : 'เลือกไฟล์วิดีโอเพื่ออัปโหลด')}
                                <input type="file" id="ss-video-file" accept=".mp4,.mov,.webm,.m4v,video/mp4,video/quicktime,video/webm" hidden ${state.uploadingVideo ? 'disabled' : ''}>
                            </label>
                        </div>

                        <div class="ss-field" style="margin-top: 0.9rem;">
                            <label>ข้อความโปรโมชั่นสำหรับประกาศฟรีบน LINE OA (ไม่บังคับ)</label>
                            <textarea id="ss-video-notes" rows="3" class="ss-input" placeholder="เช่น แจกโค้ดส่วนลด 15% สำหรับสมาชิก Bare Minimum หรือหมายเหตุเพิ่มเติมถึงทีมงาน">${escapeHtml(state.videoDraftNotes)}</textarea>
                        </div>

                        <button type="button" class="btn btn-primary btn-full" id="ss-save-video-btn" style="margin-top: 1rem;" ${state.savingVideo || state.uploadingVideo || !state.videoDraftURL ? 'disabled' : ''}>
                            ${state.savingVideo ? 'กำลังบันทึก...' : (videoReady ? 'บันทึกการแก้ไขวิดีโอ → ไปขั้นตอนที่ 4' : 'ส่งวิดีโอให้ทีมงานยืนยัน → ไปขั้นตอนที่ 4')}
                        </button>

                        ${videoReady ? `
                            <div style="display:flex;gap:0.5rem;margin-top:0.65rem;flex-wrap:wrap;">
                                <button type="button" class="ss-btn-ghost" style="flex:1;" data-ss-goto="4">
                                    ดูสถานะแคมเปญ (Your Campaign Status) →
                                </button>
                                <button type="button" class="ss-btn-danger-ghost" id="ss-ask-delete-video-btn">
                                    <i class="fas fa-trash-alt"></i> ลบวิดีโอ
                                </button>
                            </div>
                            ${state.confirmDeleteVideo ? `
                                <div class="ss-delete-confirm-bar" style="margin-top:0.75rem;margin-bottom:0;">
                                    <div>
                                        <i class="fas fa-exclamation-triangle"></i>
                                        <strong>ยืนยันลบวิดีโอโฆษณานี้?</strong>
                                        <span>สถานะแคมเปญจะเปลี่ยนเป็น Waiting for Video Ads Upload จนกว่าจะอัปโหลดวิดีโอใหม่</span>
                                    </div>
                                    <div class="ss-delete-confirm-actions">
                                        <button type="button" class="ss-btn-ghost" id="ss-cancel-delete-video-btn">ยกเลิก</button>
                                        <button type="button" class="ss-btn-danger" id="ss-confirm-delete-video-btn" ${state.deletingVideo ? 'disabled' : ''}>
                                            ${state.deletingVideo ? 'กำลังลบ...' : '<i class="fas fa-trash-alt"></i> ยืนยันลบวิดีโอ'}
                                        </button>
                                    </div>
                                </div>
                            ` : ''}
                        ` : ''}
                    `}
                </div>
            </div>
        `;
    }

    // ---- STEP 4: YOUR CAMPAIGN STATUS ----
    function renderStep4() {
        const item = getActiveItem();
        if (!item) {
            return renderNeedBookingGuard(4, 'Step 4: Your Campaign Status', 'ตรวจสอบสถานะแคมเปญของคุณว่าได้รับการยืนยันจากทีมงานและพร้อมขึ้นจอตามวันที่เลือก หรือมีรายการที่ต้องแก้ไข');
        }
        const b = item.booking;
        if (b.slot_status === 'cancelled') {
            return renderStep2();
        }
        const custStatus = getCustomerCampaignStatus(b);
        const reviewNotes = (b.review_notes || '').trim();

        let statusBannerHtml = '';
        if (custStatus.key === 'confirmed') {
            statusBannerHtml = `
                <div class="ss-golive-box is-ready" style="margin-top:0;margin-bottom:1rem;background:#065f46;border-color:#047857;">
                    <i class="fas fa-check-circle" style="color:#6ee7b7;"></i>
                    <div>
                        <span class="ss-pill pill-confirmed" style="margin-bottom:0.45rem;">Confirmed</span>
                        <strong style="color:#ffffff;">ยืนยันแคมเปญเรียบร้อยแล้ว! โฆษณาของคุณจะขึ้นจอตามวันที่เลือก</strong>
                        <span style="color:rgba(255,255,255,0.92);">
                            ทีมงาน Bare Minimum ได้ยืนยันแคมเปญของคุณเรียบร้อยแล้ว โฆษณาจะออกอากาศในวันที่
                            <strong>จ. ${escapeHtml(formatThaiDate(b.start_date, false))} – อา. ${escapeHtml(formatThaiDate(b.end_date, false))}</strong>
                            (ทุกวัน 06:00 – 22:00 น. · 192 ครั้ง/วัน)
                        </span>
                        ${reviewNotes ? `<div style="margin-top:0.55rem;padding:0.5rem 0.75rem;border-radius:10px;background:rgba(255,255,255,0.12);color:#ffffff;"><strong>หมายเหตุจากทีมงาน:</strong> ${escapeHtml(reviewNotes)}</div>` : ''}
                        <div style="margin-top:0.85rem;">
                            <button type="button" class="btn btn-sm" data-ss-print-receipt style="background:#ffffff;color:#065f46;border:none;font-weight:700;padding:0.5rem 1.05rem;border-radius:999px;cursor:pointer;">
                                <i class="fas fa-receipt"></i> ดาวน์โหลดใบเสร็จรับเงิน (PDF)
                            </button>
                        </div>
                    </div>
                </div>
            `;
        } else if (custStatus.key === 'issue') {
            statusBannerHtml = `
                <div class="ss-golive-box" style="margin-top:0;margin-bottom:1rem;background:#fef2f2;border-color:#fca5a5;color:#991b1b;">
                    <i class="fas fa-exclamation-triangle" style="color:#dc2626;"></i>
                    <div>
                        <span class="ss-pill" style="background:#fee2e2;color:#b91c1c;margin-bottom:0.45rem;">Issue Found</span>
                        <strong style="color:#991b1b;">พบปัญหาที่ต้องแก้ไขก่อนนำแคมเปญขึ้นจอ</strong>
                        <span>${escapeHtml(reviewNotes || 'ทีมงานตรวจพบข้อมูลหรือไฟล์ที่ต้องแก้ไข กรุณาตรวจสอบและอัปโหลดใหม่อีกครั้ง หรือติดต่อทีมงานที่ hello@bareminimum.co.th')}</span>
                        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.75rem;">
                            <button type="button" class="btn btn-primary btn-sm" data-ss-goto="3">อัปโหลดวิดีโอใหม่ (Step 3)</button>
                            <button type="button" class="ss-btn-ghost" data-ss-goto="2">ตรวจสอบการชำระเงิน (Step 2)</button>
                        </div>
                    </div>
                </div>
            `;
        } else if (custStatus.key === 'pending') {
            statusBannerHtml = `
                <div class="ss-golive-box is-ready" style="margin-top:0;margin-bottom:1rem;">
                    <i class="fas fa-hourglass-half"></i>
                    <div>
                        <span class="ss-pill pill-deposit" style="margin-bottom:0.45rem;">Pending</span>
                        <strong>แคมเปญของคุณอยู่ระหว่างการตรวจสอบจากทีมงาน Bare Minimum</strong>
                        <span>เราได้รับข้อมูลแคมเปญของคุณครบถ้วนแล้ว เมื่อทีมงานยืนยันเรียบร้อย สถานะจะอัปเดตเป็น <strong>Confirmed</strong> พร้อมขึ้นจอในวันที่ ${escapeHtml(formatThaiDate(b.start_date, false))} ทันที</span>
                        ${reviewNotes ? `<div style="margin-top:0.55rem;padding:0.5rem 0.75rem;border-radius:10px;background:rgba(255,255,255,0.12);color:#ffffff;"><strong>หมายเหตุจากทีมงาน:</strong> ${escapeHtml(reviewNotes)}</div>` : ''}
                        <div style="margin-top:0.85rem;">
                            <button type="button" class="btn btn-sm" data-ss-print-receipt style="background:#ffffff;color:#065f46;border:none;font-weight:700;padding:0.5rem 1.05rem;border-radius:999px;cursor:pointer;">
                                <i class="fas fa-receipt"></i> ดาวน์โหลดใบเสร็จรับเงิน (PDF)
                            </button>
                        </div>
                    </div>
                </div>
            `;
        } else if (custStatus.key === 'waiting_video') {
            statusBannerHtml = `
                <div class="ss-golive-box" style="margin-top:0;margin-bottom:1rem;">
                    <i class="fas fa-video"></i>
                    <div>
                        <span class="ss-pill pill-booked" style="margin-bottom:0.45rem;">Waiting for Video Ads Upload</span>
                        <strong>รออัปโหลดวิดีโอโฆษณา 15 วินาที</strong>
                        <span>เราได้รับหลักฐานการชำระเงินของคุณแล้ว กรุณาอัปโหลดไฟล์วิดีโอโฆษณาใน Step 3 เพื่อให้ทีมงานดำเนินการตรวจสอบแคมเปญ</span>
                        <div style="margin-top:0.75rem;">
                            <button type="button" class="btn btn-primary btn-sm" data-ss-goto="3">ไปอัปโหลดวิดีโอ (Step 3) →</button>
                        </div>
                    </div>
                </div>
            `;
        } else {
            statusBannerHtml = `
                <div class="ss-golive-box" style="margin-top:0;margin-bottom:1rem;">
                    <i class="fas fa-clock"></i>
                    <div>
                        <span class="ss-pill pill-booked" style="margin-bottom:0.45rem;">Waiting for payment</span>
                        <strong>รอการชำระเงินและแนบหลักฐานการชำระเงิน</strong>
                        <span>กรุณาชำระเงินและแนบหลักฐานการชำระเงินใน Step 2 จากนั้นอัปโหลดวิดีโอโฆษณาใน Step 3 เพื่อให้ทีมงานตรวจสอบและยืนยันแคมเปญของคุณ</span>
                        <div style="margin-top:0.75rem;">
                            <button type="button" class="btn btn-primary btn-sm" data-ss-goto="2">ไปชำระเงิน (Step 2) →</button>
                        </div>
                    </div>
                </div>
            `;
        }

        return `
            ${renderActiveCampaignBanner(b)}

            <div class="ss-step-intro">
                <span class="ss-step-kicker">Step 4: Your Campaign Status</span>
                <h4>สถานะแคมเปญของคุณ</h4>
                <p>ติดตามสถานะแคมเปญของคุณและกำหนดวันขึ้นจอแสดงผลได้ที่นี่</p>
            </div>

            <div class="ss-card-simple">
                ${statusBannerHtml}

                <div class="ss-checklist">
                    <div class="ss-check-item done">
                        <span class="ss-check-icon"><i class="fas fa-calendar-alt"></i></span>
                        <div class="ss-check-body">
                            <strong>รายละเอียดแคมเปญ</strong>
                            <span>จ. ${escapeHtml(formatThaiDate(b.start_date, true))} – อา. ${escapeHtml(formatThaiDate(b.end_date, true))} (${b.weeks_count} สัปดาห์) · ${escapeHtml((b.dispenser_names || []).join(', '))} · ${b.slots_per_week} สล็อต/ตู้/สัปดาห์</span>
                        </div>
                        <span class="ss-pill ${escapeHtml(custStatus.pillCls)}" ${custStatus.style ? `style="${custStatus.style}"` : ''}>${escapeHtml(custStatus.label)}</span>
                    </div>
                </div>

                <div class="ss-step-footer">
                    <button type="button" class="ss-btn-ghost" data-ss-goto="3">${custStatus.key === 'confirmed' ? '← ดูรายละเอียดวิดีโอ' : '← กลับไปแก้ไขวิดีโอ'}</button>
                    <div style="display:flex;gap:0.65rem;flex-wrap:wrap;">
                        <button type="button" class="ss-btn-ghost" id="ss-print-quotation-btn-2">
                            <i class="fas fa-file-pdf"></i> ใบเสนอราคา (PDF)
                        </button>
                        ${custStatus.key === 'confirmed' ? `
                        <button type="button" class="ss-btn-ghost" data-ss-print-receipt style="border-color:#a7f3d0;background:#ecfdf5;color:#065f46;">
                            <i class="fas fa-receipt"></i> ดาวน์โหลดใบเสร็จรับเงิน (PDF)
                        </button>` : ''}
                        <button type="button" class="btn btn-primary btn-sm" id="ss-book-another-btn">
                            <i class="fas fa-plus"></i> จองแคมเปญใหม่
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    function renderNeedBookingGuard(stepNum, title, desc) {
        const extraSpecLinks = stepNum === 3 ? `
            <div style="margin-top:1rem;display:flex;justify-content:center;gap:0.55rem;flex-wrap:wrap;">
                <a href="assets/Bare_Minimum_Video_Ad_Specifications.pdf" target="_blank" rel="noopener noreferrer" class="ss-btn-ghost" style="text-decoration:none;display:inline-flex;align-items:center;gap:0.4rem;">
                    <i class="fas fa-file-pdf" style="color:#b91c1c;"></i> ดูข้อกำหนดวิดีโอโฆษณา (PDF)
                </a>
            </div>
        ` : '';
        return `
            <div class="ss-guard-box">
                <span class="ss-step-kicker">${escapeHtml(title)}</span>
                <h4>ยังไม่ได้เลือกแคมเปญ</h4>
                <p>${escapeHtml(desc)}</p>
                <div class="ss-guard-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-ss-goto="1">
                        <i class="fas fa-calendar-plus"></i> เริ่มจองสล็อตที่ Step 1
                    </button>
                    <button type="button" class="ss-btn-ghost" id="ss-open-drawer-from-guard">
                        <i class="fas fa-search"></i> มีรหัสจองอยู่แล้ว? ค้นหาแคมเปญเดิม
                    </button>
                </div>
                ${extraSpecLinks}
            </div>
        `;
    }

    // ---- Master Render & Stepper State ----
    function updateStepperUI() {
        const stepper = document.getElementById('ss-five-stepper');
        if (!stepper) return;
        const item = getActiveItem();
        const b = item ? item.booking : null;
        const stepDone = {
            1: Boolean(b),
            2: Boolean(b && (b.payment_status === 'paid' || b.payment_status === 'deposit')),
            3: Boolean(b && b.video_ad_status === 'uploaded' && b.video_ad_url),
            4: Boolean(b && b.review_status === 'approved' && b.payment_confirmed && b.video_confirmed)
        };

        stepper.querySelectorAll('[data-ss-step]').forEach(btn => {
            const n = Number(btn.getAttribute('data-ss-step'));
            btn.classList.toggle('active', n === state.currentStep);
            btn.classList.toggle('done', stepDone[n] && n !== state.currentStep);
            const circle = btn.querySelector('.ss-step-circle');
            if (circle) {
                circle.innerHTML = stepDone[n] ? '<i class="fas fa-check"></i>' : String(n);
            }
        });
    }

    function render() {
        const body = document.getElementById('ss-modal-body');
        if (!body) return;

        renderMyDrawer();
        updateStepperUI();

        let alertsHtml = '';
        if (state.errorMsg) {
            alertsHtml += `<div class="ss-alert ss-alert-error"><i class="fas fa-exclamation-circle"></i> <span>${escapeHtml(state.errorMsg)}</span></div>`;
        }
        if (state.successMsg) {
            alertsHtml += `<div class="ss-alert ss-alert-success"><i class="fas fa-check-circle"></i> <span>${escapeHtml(state.successMsg)}</span></div>`;
        }

        if (state.loading) {
            body.innerHTML = `${alertsHtml}<div class="ss-loading-state"><i class="fas fa-spinner fa-spin"></i> กำลังโหลดตารางสล็อตว่าง...</div>`;
            return;
        }

        let html = '';
        if (state.currentStep === 1) html = renderStep1();
        else if (state.currentStep === 2) html = renderStep2();
        else if (state.currentStep === 3) html = renderStep3();
        else html = renderStep4();

        body.innerHTML = alertsHtml + html;
        bindBodyEvents();
    }

    function bindBodyEvents() {
        const body = document.getElementById('ss-modal-body');
        if (!body) return;

        // Generic step jump buttons
        body.querySelectorAll('[data-ss-goto]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.currentStep = Number(btn.getAttribute('data-ss-goto'));
                state.errorMsg = '';
                render();
            });
        });

        // Open drawer from empty guard
        const openDrawerGuard = body.querySelector('#ss-open-drawer-from-guard');
        if (openDrawerGuard) {
            openDrawerGuard.addEventListener('click', () => {
                state.showMyDrawer = true;
                render();
            });
        }

        // Step 1 events
        body.querySelectorAll('[data-ss-toggle-disp]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-ss-toggle-disp');
                if (state.selectedDispenserIds.includes(id)) {
                    state.selectedDispenserIds = state.selectedDispenserIds.filter(x => x !== id);
                } else {
                    state.selectedDispenserIds = [...state.selectedDispenserIds, id];
                }
                render();
            });
        });

        const minusBtn = body.querySelector('#ss-qty-minus');
        const plusBtn = body.querySelector('#ss-qty-plus');
        if (minusBtn) minusBtn.addEventListener('click', () => {
            const next = Math.max(1, state.slotsPerWeek - 1);
            if (next !== state.slotsPerWeek) {
                state.slotsPerWeek = next;
                loadAvailabilityAndMyBookings();
            }
        });
        if (plusBtn) plusBtn.addEventListener('click', () => {
            const next = Math.min(state.maxSlots, state.slotsPerWeek + 1);
            if (next !== state.slotsPerWeek) {
                state.slotsPerWeek = next;
                loadAvailabilityAndMyBookings();
            }
        });

        body.querySelectorAll('[data-ss-shift-weeks]').forEach(btn => {
            btn.addEventListener('click', () => {
                const delta = Number(btn.getAttribute('data-ss-shift-weeks'));
                state.calendarBaseMonday = delta === 0
                    ? (state.minStartMonday || defaultMinStartMondayISO)
                    : toISO(addDays(parseISO(state.calendarBaseMonday), delta * 7));
                loadAvailabilityAndMyBookings();
            });
        });

        body.querySelectorAll('[data-ss-jump-code]').forEach(chip => {
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                selectCampaign(chip.getAttribute('data-ss-jump-code'));
            });
        });

        body.querySelectorAll('[data-ss-pick-week]').forEach(el => {
            el.addEventListener('click', () => {
                const wk = el.getAttribute('data-ss-pick-week');
                if (!isWeekSelectable(wk)) return;
                if (!state.selectedStartMonday || (state.selectedEndMonday && state.selectedEndMonday !== state.selectedStartMonday)) {
                    state.selectedStartMonday = wk;
                    state.selectedEndMonday = wk;
                } else if (wk < state.selectedStartMonday) {
                    state.selectedEndMonday = state.selectedStartMonday;
                    state.selectedStartMonday = wk;
                } else {
                    state.selectedEndMonday = wk;
                }
                render();
            });
        });

        const clearWks = body.querySelector('#ss-clear-weeks');
        if (clearWks) clearWks.addEventListener('click', () => { state.selectedStartMonday = ''; state.selectedEndMonday = ''; render(); });

        body.querySelectorAll('[data-ss-field]').forEach(inp => {
            inp.addEventListener('input', e => { state.form[inp.getAttribute('data-ss-field')] = e.target.value; });
        });

        body.querySelectorAll('[data-ss-cust-type]').forEach(btn => {
            btn.addEventListener('click', () => {
                const isCorp = btn.getAttribute('data-ss-cust-type') === 'corporate';
                state.showCorporateFields = isCorp;
                state.form.wht_exempt = !isCorp;
                render();
            });
        });

        const submitStep1 = body.querySelector('#ss-submit-step1-btn');
        if (submitStep1) {
            submitStep1.addEventListener('click', () => {
                if (state.editingCode) handleUpdateBooking();
                else handleCreateBooking();
            });
        }

        const cancelEditBtn = body.querySelector('#ss-cancel-edit-btn');
        if (cancelEditBtn) cancelEditBtn.addEventListener('click', cancelEditCampaign);

        // Edit & Delete campaign buttons (Active Campaign Banner + Edit Mode bar)
        body.querySelectorAll('[data-ss-edit-code]').forEach(btn => {
            btn.addEventListener('click', () => startEditCampaign(btn.getAttribute('data-ss-edit-code')));
        });
        body.querySelectorAll('[data-ss-ask-delete]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.confirmDeleteCode = btn.getAttribute('data-ss-ask-delete');
                render();
            });
        });
        body.querySelectorAll('[data-ss-cancel-delete]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.confirmDeleteCode = '';
                render();
            });
        });
        body.querySelectorAll('[data-ss-confirm-delete]').forEach(btn => {
            btn.addEventListener('click', () => handleDeleteCampaign(btn.getAttribute('data-ss-confirm-delete')));
        });

        // Shared quotation & receipt print buttons
        body.querySelectorAll('#ss-print-quotation-btn, #ss-print-quotation-btn-2').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = getActiveItem();
                if (item) openQuotationPrint(item.booking);
            });
        });
        body.querySelectorAll('[data-ss-print-receipt]').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = getActiveItem();
                if (item) openReceiptPrint(item.booking);
            });
        });

        // Copy bank account number
        body.querySelectorAll('[data-ss-copy]').forEach(btn => {
            btn.addEventListener('click', () => {
                const text = btn.getAttribute('data-ss-copy');
                if (navigator.clipboard && text) {
                    navigator.clipboard.writeText(text).then(() => {
                        btn.innerHTML = '<i class="fas fa-check"></i> คัดลอกแล้ว';
                        setTimeout(() => { btn.innerHTML = '<i class="far fa-copy"></i> คัดลอก'; }, 1800);
                    });
                }
            });
        });

        // Copy 1-Click Magic Link
        body.querySelectorAll('[data-ss-copy-magic]').forEach(btn => {
            btn.addEventListener('click', () => {
                const text = btn.getAttribute('data-ss-copy-magic');
                if (navigator.clipboard && text) {
                    navigator.clipboard.writeText(text).then(() => {
                        btn.innerHTML = '<i class="fas fa-check"></i> คัดลอก Campaign Link แล้ว';
                        setTimeout(() => { btn.innerHTML = '<i class="fas fa-link"></i> คัดลอก Campaign Link'; }, 2000);
                    });
                }
            });
        });

        // Step 2 payment controls
        body.querySelectorAll('[data-ss-pay-type]').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = getActiveItem();
                if (!item) return;
                prefillPaymentForBooking(item.booking, btn.getAttribute('data-ss-pay-type'));
                render();
            });
        });

        const payAmt = body.querySelector('#ss-pay-amount');
        const payDt = body.querySelector('#ss-pay-datetime');
        const payWht = body.querySelector('#ss-pay-wht');
        if (payAmt) payAmt.addEventListener('input', e => { state.payAmount = e.target.value; });
        if (payDt) payDt.addEventListener('input', e => { state.payDateTime = e.target.value; });
        if (payWht) payWht.addEventListener('input', e => { state.payWHTAmount = e.target.value; });

        const slipFile = body.querySelector('#ss-slip-file');
        if (slipFile) {
            slipFile.addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                state.uploadingSlip = true;
                state.errorMsg = '';
                render();
                try {
                    const res = await uploadFile(file, 'slip');
                    state.paySlipURL = res.url;
                    state.paySlipName = res.filename || file.name;
                } catch (err) {
                    state.errorMsg = err.message;
                } finally {
                    state.uploadingSlip = false;
                    render();
                }
            });
        }

        const whtFile = body.querySelector('#ss-wht-file');
        if (whtFile) {
            whtFile.addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                state.uploadingWHT = true;
                state.errorMsg = '';
                render();
                try {
                    const res = await uploadFile(file, 'wht');
                    state.payWHTDocURL = res.url;
                    state.payWHTDocName = res.filename || file.name;
                } catch (err) {
                    state.errorMsg = err.message;
                } finally {
                    state.uploadingWHT = false;
                    render();
                }
            });
        }

        const submitPay = body.querySelector('#ss-submit-payment-btn');
        if (submitPay) submitPay.addEventListener('click', handleSubmitPayment);

        const editPayBtn = body.querySelector('#ss-edit-payment-btn');
        if (editPayBtn) {
            editPayBtn.addEventListener('click', () => {
                const item = getActiveItem();
                if (item) startEditPayment(item.booking);
            });
        }
        const cancelEditPayBtn = body.querySelector('#ss-cancel-edit-payment-btn');
        if (cancelEditPayBtn) {
            cancelEditPayBtn.addEventListener('click', () => {
                state.editingPaymentId = 0;
                const item = getActiveItem();
                if (item) prefillPaymentForBooking(item.booking);
                render();
            });
        }
        body.querySelectorAll('[data-ss-ask-delete-payment]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.confirmDeletePaymentId = Number(btn.getAttribute('data-ss-ask-delete-payment')) || -1;
                render();
            });
        });
        const cancelDelPay = body.querySelector('#ss-cancel-delete-payment-btn');
        if (cancelDelPay) cancelDelPay.addEventListener('click', () => { state.confirmDeletePaymentId = 0; render(); });
        const confirmDelPay = body.querySelector('#ss-confirm-delete-payment-btn');
        if (confirmDelPay) {
            confirmDelPay.addEventListener('click', () => {
                const pid = state.confirmDeletePaymentId > 0 ? state.confirmDeletePaymentId : 0;
                handleDeletePayment(pid);
            });
        }

        // Step 3 video controls
        const videoFile = body.querySelector('#ss-video-file');
        if (videoFile) {
            videoFile.addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                state.uploadingVideo = true;
                state.errorMsg = '';
                render();
                try {
                    const res = await uploadFile(file, 'video');
                    state.videoDraftURL = res.url;
                    state.videoDraftName = res.filename || file.name;
                } catch (err) {
                    state.errorMsg = err.message;
                } finally {
                    state.uploadingVideo = false;
                    render();
                }
            });
        }

        const videoNotes = body.querySelector('#ss-video-notes');
        if (videoNotes) videoNotes.addEventListener('input', e => { state.videoDraftNotes = e.target.value; });

        const saveVideo = body.querySelector('#ss-save-video-btn');
        if (saveVideo) saveVideo.addEventListener('click', handleSaveVideo);

        const askDelVideo = body.querySelector('#ss-ask-delete-video-btn');
        if (askDelVideo) askDelVideo.addEventListener('click', () => { state.confirmDeleteVideo = true; render(); });
        const cancelDelVideo = body.querySelector('#ss-cancel-delete-video-btn');
        if (cancelDelVideo) cancelDelVideo.addEventListener('click', () => { state.confirmDeleteVideo = false; render(); });
        const confirmDelVideo = body.querySelector('#ss-confirm-delete-video-btn');
        if (confirmDelVideo) confirmDelVideo.addEventListener('click', handleDeleteVideo);

        // Step 5 book another
        const bookAnother = body.querySelector('#ss-book-another-btn');
        if (bookAnother) bookAnother.addEventListener('click', startNewCampaign);
        const rebookBtn = body.querySelector('#ss-rebook-cancelled-btn');
        if (rebookBtn) rebookBtn.addEventListener('click', startNewCampaign);
    }

    function openModal() {
        const modal = document.getElementById('modal-self-service');
        if (!modal) return;
        state.isOpen = true;
        state.errorMsg = '';
        state.successMsg = '';
        state.showMyDrawer = false;
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
        loadAvailabilityAndMyBookings();
    }

    function closeModal() {
        const modal = document.getElementById('modal-self-service');
        if (!modal) return;
        state.isOpen = false;
        modal.classList.remove('active');
        document.body.style.overflow = '';
    }

    document.addEventListener('DOMContentLoaded', () => {
        const modal = document.getElementById('modal-self-service');
        if (!modal) return;

        document.querySelectorAll('.btn-self-service-trigger').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                openModal();
            });
        });

        const toggleMyBtn = document.getElementById('ss-toggle-my-campaigns');
        if (toggleMyBtn) {
            toggleMyBtn.addEventListener('click', () => {
                state.showMyDrawer = !state.showMyDrawer;
                renderMyDrawer();
            });
        }

        const stepper = document.getElementById('ss-five-stepper');
        if (stepper) {
            stepper.querySelectorAll('[data-ss-step]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const step = Number(btn.getAttribute('data-ss-step'));
                    state.currentStep = step;
                    state.showMyDrawer = false;
                    state.confirmDeleteCode = '';
                    if (step > 1) state.editingCode = '';
                    state.errorMsg = '';
                    if (step > 1 && !state.activeCode && state.myItems.length > 0) {
                        selectCampaign(state.myItems[0].booking.booking_code, step);
                        return;
                    }
                    render();
                });
            });
        }

        const closeBtn = modal.querySelector('.ss-modal-close');
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.isOpen) closeModal(); });

        const directBtn = document.getElementById('ss-open-direct-contact');
        if (directBtn) {
            directBtn.addEventListener('click', () => {
                closeModal();
                const contactModal = document.getElementById('modal-partner');
                if (contactModal) {
                    contactModal.classList.add('active');
                    document.body.style.overflow = 'hidden';
                }
            });
        }

        // Auto-open campaign if user arrived via 1-Click Magic Link (?code=...&token=...)
        const params = new URLSearchParams(window.location.search);
        const magicCode = (params.get('code') || '').trim();
        const magicToken = (params.get('token') || '').trim();
        if (magicCode && magicToken) {
            try {
                const cleanUrl = window.location.pathname + (window.location.hash || '');
                window.history.replaceState({}, document.title, cleanUrl);
            } catch { /* ignore history errors */ }
            openFromMagicLinkParams(magicCode, magicToken);
        }
    });
})();
