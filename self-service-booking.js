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

    function isMachineWeekPastEndDate(machineId, weekStartISO) {
        const disp = state.dispensers.find(d => d.id === machineId);
        if (!disp || !disp.published_end_date) return false;
        const weekEndISO = toISO(addDays(parseISO(weekStartISO), 6));
        return weekEndISO > disp.published_end_date;
    }

    function isMachineWeekUnavailable(machineId, weekStartISO) {
        if (isMachineWeekPastEndDate(machineId, weekStartISO)) return true;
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
                if (isMachineWeekPastEndDate(mid, wk.start)) {
                    issues.push(`${name} สิ้นสุดบริการวันที่ ${formatThaiDate(disp.published_end_date, true)} (ไม่สามารถจองสัปดาห์ ${formatThaiDate(wk.start, true)} ได้)`);
                } else if (isMachineWeekUnavailable(mid, wk.start)) {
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

    function isPaymentLocked(b) {
        return Boolean(b && (b.payment_confirmed || getCustomerCampaignStatus(b).key === 'confirmed'));
    }

    function isVideoLocked(b) {
        return Boolean(b && (b.video_confirmed || getCustomerCampaignStatus(b).key === 'confirmed'));
    }

    function startEditPayment(b) {
        if (!b || isPaymentLocked(b)) return;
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
        if (isPaymentLocked(item.booking)) {
            state.errorMsg = 'หลักฐานการชำระเงินได้รับการยืนยันจากทีมงานแล้ว ไม่สามารถแก้ไขได้';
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
        if (isPaymentLocked(item.booking)) {
            state.errorMsg = 'หลักฐานการชำระเงินได้รับการยืนยันจากทีมงานแล้ว ไม่สามารถลบได้';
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
        if (isVideoLocked(item.booking)) {
            state.errorMsg = 'วิดีโอโฆษณาได้รับการยืนยันจากทีมงานแล้ว ไม่สามารถลบได้';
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
        if (isVideoLocked(item.booking)) {
            state.errorMsg = 'วิดีโอโฆษณาได้รับการยืนยันจากทีมงานแล้ว ไม่สามารถแก้ไขได้';
            render();
            return;
        }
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

    const DOC_THAI_MONTHS = [
        'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];
    const DOC_THAI_MONTHS_SHORT = [
        'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
        'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
    ];

    function formatDocThaiDate(dateStr, short = false) {
        if (!dateStr) return '-';
        const clean = String(dateStr).slice(0, 10);
        const parts = clean.split('-');
        if (parts.length !== 3) return dateStr;
        const year = parseInt(parts[0], 10);
        const monthIdx = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        if (isNaN(year) || isNaN(monthIdx) || isNaN(day) || monthIdx < 0 || monthIdx > 11) {
            return dateStr;
        }
        const beYear = year + 543;
        const monthName = short ? DOC_THAI_MONTHS_SHORT[monthIdx] : DOC_THAI_MONTHS[monthIdx];
        return `${day} ${monthName} ${beYear}`;
    }

    function formatDocThaiDateTime(isoStr) {
        if (!isoStr) return '-';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return isoStr;
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Bangkok',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).formatToParts(d);
        const get = (t) => parts.find((p) => p.type === t)?.value || '00';
        const datePart = formatDocThaiDate(`${get('year')}-${get('month')}-${get('day')}`, true);
        const hour = get('hour') === '24' ? '00' : get('hour');
        return `${datePart} เวลา ${hour}:${get('minute')} น.`;
    }

    function formatDocMultilineHTML(text) {
        return escapeHtml(String(text || '').trim()).replace(/\r?\n/g, '<br/>');
    }

    function getThaiDocumentMeta(docType, applyVAT) {
        switch (docType) {
            case 'quotation':
            case 'quotation_billing':
            case 'billing_full':
                return {
                    thTitle: 'ใบเสนอราคา / ใบแจ้งหนี้',
                    enTitle: 'QUOTATION / INVOICE',
                    badge: 'ต้นฉบับ · ORIGINAL',
                    isReceipt: false,
                    isQuotation: true,
                    accent: '#111111'
                };
            case 'receipt_deposit':
                return {
                    thTitle: applyVAT ? 'ใบกำกับภาษี / ใบเสร็จรับเงินมัดจำ' : 'ใบเสร็จรับเงินมัดจำ',
                    enTitle: applyVAT ? 'TAX INVOICE / DEPOSIT RECEIPT' : 'DEPOSIT RECEIPT',
                    badge: 'ต้นฉบับ · ORIGINAL',
                    isReceipt: true,
                    isQuotation: false,
                    accent: '#111111'
                };
            case 'receipt_remaining':
                return {
                    thTitle: applyVAT ? 'ใบกำกับภาษี / ใบเสร็จรับเงิน (ส่วนที่เหลือ)' : 'ใบเสร็จรับเงิน (ส่วนที่เหลือ)',
                    enTitle: applyVAT ? 'TAX INVOICE / RECEIPT (REMAINING)' : 'RECEIPT (REMAINING BALANCE)',
                    badge: 'ต้นฉบับ · ORIGINAL',
                    isReceipt: true,
                    isQuotation: false,
                    accent: '#111111'
                };
            case 'receipt_full':
                return {
                    thTitle: applyVAT ? 'ใบกำกับภาษี / ใบเสร็จรับเงิน' : 'ใบเสร็จรับเงิน',
                    enTitle: applyVAT ? 'TAX INVOICE / RECEIPT' : 'RECEIPT',
                    badge: 'ต้นฉบับ · ORIGINAL',
                    isReceipt: true,
                    isQuotation: false,
                    accent: '#111111'
                };
            default:
                return {
                    thTitle: 'ใบเสนอราคา / ใบแจ้งหนี้',
                    enTitle: 'QUOTATION / INVOICE',
                    badge: 'ต้นฉบับ · ORIGINAL',
                    isReceipt: false,
                    isQuotation: true,
                    accent: '#111111'
                };
        }
    }

    async function inlineImageToDataURL(url) {
        const clean = String(url || '').trim();
        if (!clean || clean.startsWith('data:')) return clean;
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 4000);
            const res = await fetch(clean, { mode: 'cors', signal: controller.signal });
            clearTimeout(timer);
            if (!res.ok) return clean;
            const blob = await res.blob();
            return await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : clean);
                reader.onerror = () => resolve(clean);
                reader.readAsDataURL(blob);
            });
        } catch {
            return clean;
        }
    }

    // ---- Official Thai A4 Document Engine (Exact match with Backoffice thaiDocuments.js) ----
    function buildThaiDocumentHTML({ doc, booking, settings }) {
        const applyVAT = Boolean(booking?.apply_vat);
        const baseMeta = getThaiDocumentMeta(doc.doc_type, applyVAT);
        const customAccent =
            settings?.doc_accent_color && /^#[0-9a-fA-F]{3,8}$/.test(settings.doc_accent_color.trim())
                ? settings.doc_accent_color.trim()
                : '';
        const meta = {
            ...baseMeta,
            accent: customAccent || baseMeta.accent
        };
        const cust = booking?.customer || {};

        const companyNameTH = settings?.company_name_th || 'บริษัท แบร์ มินิมัม มีเดีย จำกัด';
        const companyNameEN = settings?.company_name_en || 'Bare Minimum Media Co., Ltd.';
        const companyBranch = settings?.branch_name || 'สำนักงานใหญ่';
        const companyTaxID = String(settings?.tax_id || '').trim();
        const companyAddress = String(settings?.address || '').trim();
        const companyPhone = String(settings?.phone || '').trim();
        const companyEmail = String(settings?.email || '').trim();
        const companyContactLine = [
            companyPhone ? `โทร: ${escapeHtml(companyPhone)}` : '',
            companyEmail ? `อีเมล: ${escapeHtml(companyEmail)}` : ''
        ]
            .filter(Boolean)
            .join(' | ');

        const custAddress = String(cust.address || '').trim();
        const custTaxID = String(cust.tax_id || '').trim();
        const custPerson = String(cust.contact_person || '').trim();
        const custPhone = String(cust.contact_phone || '').trim();
        const custEmail = String(cust.contact_email || '').trim();
        const custLegacyContact = !custPhone && !custEmail ? String(cust.contact_detail || '').trim() : '';

        const dispensers = Array.isArray(booking?.dispenser_names) ? booking.dispenser_names : [];
        const periodStr = `${formatDocThaiDate(booking?.start_date, true)} – ${formatDocThaiDate(booking?.end_date, true)} (${booking?.weeks_count || 1} สัปดาห์)`;
        const unitLabel = `${booking?.total_units || 1} สล็อต·สัปดาห์`;

        const linkedPayment =
            doc.payment_id && Array.isArray(booking?.payments)
                ? booking.payments.find((p) => p.id === doc.payment_id)
                : null;

        const isPartialOrInstallment =
            doc.doc_type === 'billing_deposit' ||
            doc.doc_type === 'billing_remaining' ||
            doc.doc_type === 'receipt_deposit' ||
            doc.doc_type === 'receipt_remaining';

        const installmentNote =
            doc.doc_type === 'billing_deposit'
                ? booking?.deposit_type === 'amount'
                    ? 'เรียกเก็บงวดมัดจำเพื่อยืนยันการจองสล็อตโฆษณา'
                    : `เรียกเก็บงวดมัดจำ ${booking?.deposit_percent || 50}% เพื่อยืนยันการจองสล็อตโฆษณา`
                : doc.doc_type === 'billing_remaining'
                    ? `เรียกเก็บยอดคงเหลือ (หักยอดชำระแล้ว ${formatTHB(booking?.settled_amount || 0)} บาท จากยอดรวม ${formatTHB(booking?.total_amount || 0)} บาท)`
                    : doc.doc_type === 'receipt_deposit'
                        ? booking?.deposit_type === 'amount'
                            ? 'รับชำระค่ามัดจำของแคมเปญโฆษณา'
                            : `รับชำระค่ามัดจำ ${booking?.deposit_percent || 50}% ของแคมเปญโฆษณา`
                        : doc.doc_type === 'receipt_remaining'
                            ? 'รับชำระงวดส่วนที่เหลือของแคมเปญโฆษณา'
                            : '';

        const dueDateLabel = meta.isQuotation ? 'ยืนราคาถึงวันที่' : 'วันครบกำหนดชำระ';

        const itemDescHTML = `
    <div style="font-weight:600; color:#111111; margin-bottom:4px; font-size:12.5px;">
      ${escapeHtml(booking?.sku_name || settings?.default_sku_name || 'ค่าบริการสื่อโฆษณาหน้าจอดิจิทัล ณ จุดบริการ (Place-based Digital Screen Ads) รายสัปดาห์')}
    </div>
    ${booking?.campaign_name ? `<div style="font-size:11.5px; color:#262626; margin-bottom:3px;">แคมเปญ: <strong>${escapeHtml(booking.campaign_name)}</strong></div>` : ''}
    <div style="font-size:11.2px; color:#525252; line-height:1.6;">
      ระยะเวลาออกอากาศ: ${escapeHtml(periodStr)} (จันทร์–อาทิตย์)<br/>
      จำนวนสล็อต: ${escapeHtml(booking?.slots_per_week || 1)} สล็อต/ตู้/สัปดาห์ × ${escapeHtml(dispensers.length)} ตู้ × ${escapeHtml(booking?.weeks_count || 1)} สัปดาห์ (${escapeHtml(unitLabel)})<br/>
      จุดติดตั้ง: ${escapeHtml(dispensers.join(', ') || '-')}
      ${booking?.package_notes ? `<br/>รายละเอียด: ${escapeHtml(booking.package_notes)}` : ''}
      ${installmentNote ? `<br/><span style="color:#111111; font-weight:600;">${escapeHtml(installmentNote)}</span>` : ''}
    </div>
  `;

        const rowQty = isPartialOrInstallment ? '1 งวด' : `${booking?.total_units || 1} หน่วย`;
        const rowUnitPrice = isPartialOrInstallment
            ? formatTHB(doc.amount_subtotal)
            : formatTHB(booking?.unit_price || 0);
        const rowLineAmount = isPartialOrInstallment
            ? formatTHB(doc.amount_subtotal)
            : formatTHB((booking?.total_units || 1) * (booking?.unit_price || 0));

        const showDiscount = !isPartialOrInstallment && Number(booking?.discount_amount || 0) > 0;
        const showWHT = !booking?.wht_exempt && Number(doc.amount_wht || 0) > 0;
        const isQuotationDepositMode =
            !meta.isReceipt &&
            !isPartialOrInstallment &&
            booking?.billing_mode === 'deposit_50';
        const depositType = booking?.deposit_type === 'amount' ? 'amount' : 'percent';
        const depositPct = Number(booking?.deposit_percent || 50);
        const docTotalNum = Number(doc.amount_total || 0);
        const depositAmount = isQuotationDepositMode
            ? depositType === 'amount'
                ? Math.min(docTotalNum, Math.max(0, Math.round(Number(booking?.deposit_amount || 0) * 100) / 100))
                : Math.round(docTotalNum * depositPct) / 100
            : 0;
        const depositRatio = docTotalNum > 0 ? depositAmount / docTotalNum : 0;
        const depositLabelShort = depositType === 'amount' ? 'ยอดมัดจำ' : `ยอดมัดจำ ${depositPct}%`;
        const remainingAfterDeposit = isQuotationDepositMode
            ? Math.max(0, Math.round((docTotalNum - depositAmount) * 100) / 100)
            : 0;
        const depositWHT = isQuotationDepositMode && showWHT
            ? Math.round(Number(doc.amount_wht || 0) * depositRatio * 100) / 100
            : 0;
        const remainingWHT = isQuotationDepositMode && showWHT
            ? Math.max(0, Math.round((Number(doc.amount_wht || 0) - depositWHT) * 100) / 100)
            : 0;
        const depositNetPayable = Math.max(0, Math.round((depositAmount - depositWHT) * 100) / 100);
        const remainingNetPayable = Math.max(0, Math.round((remainingAfterDeposit - remainingWHT) * 100) / 100);

        const priorSettledAmount =
            !meta.isReceipt && !isPartialOrInstallment
                ? Math.max(0, Math.round(Number(booking?.settled_amount || 0) * 100) / 100)
                : 0;
        const hasPriorPaymentOnQuotation = priorSettledAmount > 0.005;
        const remainingAfterPaid = hasPriorPaymentOnQuotation
            ? Math.max(0, Math.round((docTotalNum - priorSettledAmount) * 100) / 100)
            : 0;
        const priorWHTCredited = Math.max(0, Math.round(Number(booking?.wht_credited_amount || 0) * 100) / 100);
        const remainingWHTAfterPaid =
            hasPriorPaymentOnQuotation && showWHT && remainingAfterPaid > 0
                ? Math.max(0, Math.round((Number(doc.amount_wht || 0) - priorWHTCredited) * 100) / 100)
                : 0;
        const remainingNetAfterPaid = Math.max(
            0,
            Math.round((remainingAfterPaid - remainingWHTAfterPaid) * 100) / 100
        );

        let paymentBlockHTML = '';
        const defaultQuotationTerms =
            '1. สล็อตโฆษณาจะได้รับการยืนยัน (Confirmed) เมื่อได้รับหลักฐานการชำระเงินแล้วเท่านั้น\n2. กรุณาอัปโหลดไฟล์วิดีโอโฆษณาความยาว 15 วินาที (9:16 MP4) อย่างน้อย 7 วันก่อนวันเริ่มออกอากาศ\n3. กรณีนิติบุคคลหักภาษี ณ ที่จ่าย ค่าโฆษณา 2% กรุณาส่งหนังสือรับรองฯ (50 ทวิ) ประกอบการออกใบเสร็จ';
        const defaultInvoiceNotes =
            'กรุณาชำระเงินภายในวันครบกำหนด และส่งหลักฐานการชำระเงินพร้อมหนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) หากมี';
        const defaultReceiptNotes =
            'ใบเสร็จรับเงินนี้จะสมบูรณ์ต่อเมื่อบริษัทฯ ได้รับเงินโอนครบถ้วนเรียบร้อยแล้ว ขอขอบคุณที่ใช้บริการ';

        if (meta.isReceipt) {
            const paymentsList = linkedPayment
                ? [linkedPayment]
                : Array.isArray(booking?.payments)
                    ? booking.payments
                    : [];
            const paymentLines = paymentsList
                .map(
                    (p) =>
                        `<div>• โอนเงินผ่านธนาคาร จำนวน <strong>${formatTHB(p.amount)} บาท</strong>${Number(p.wht_amount || 0) > 0 ? ` (หัก ณ ที่จ่าย 50 ทวิ ${formatTHB(p.wht_amount)} บาท)` : ''} — วันที่ชำระ ${escapeHtml(formatDocThaiDateTime(p.payment_date))}</div>`
                )
                .join('');
            const receiptNoteText =
                settings?.receipt_notes !== undefined && settings?.receipt_notes !== null && String(settings.receipt_notes).trim() !== ''
                    ? settings.receipt_notes
                    : defaultReceiptNotes;
            paymentBlockHTML = `
      <div class="info-box-section">
        <div class="section-heading">ข้อมูลการรับชำระเงิน (Payment Confirmation)</div>
        <div style="font-size:12.5px; color:#374151; line-height:1.6;">
          ${paymentLines || '<div>• ชำระโดยการโอนเงินผ่านธนาคารเรียบร้อยแล้ว</div>'}
          ${doc.notes ? `<div style="margin-top:4px; color:#4b5563;">หมายเหตุเอกสาร: ${escapeHtml(doc.notes)}</div>` : ''}
          ${receiptNoteText.trim() ? `<div style="margin-top:6px; padding-top:6px; border-top:1px dashed #e5e7eb; font-size:11.5px; color:#4b5563;">${formatDocMultilineHTML(receiptNoteText)}</div>` : ''}
        </div>
      </div>
    `;
        } else {
            const termsText = meta.isQuotation
                ? (settings?.quotation_terms !== undefined && settings?.quotation_terms !== null && String(settings.quotation_terms).trim() !== ''
                    ? settings.quotation_terms
                    : defaultQuotationTerms)
                : (settings?.invoice_notes !== undefined && settings?.invoice_notes !== null && String(settings.invoice_notes).trim() !== ''
                    ? settings.invoice_notes
                    : defaultInvoiceNotes);
            paymentBlockHTML = `
      <div class="info-box-section">
        <div class="section-heading">${meta.isQuotation ? 'ข้อมูลการชำระเงินและเงื่อนไขใบเสนอราคา (Payment &amp; Terms)' : 'ข้อมูลการชำระเงินและหมายเหตุใบแจ้งหนี้ (Payment &amp; Notes)'}</div>
        <div class="bank-grid">
          <div>
            <strong>ช่องทางโอนเงิน:</strong> ${escapeHtml(settings?.bank_name || 'กรุณาระบุชื่อธนาคารในการตั้งค่าบริษัท')}${settings?.bank_branch ? ` (${escapeHtml(settings.bank_branch)})` : ''}<br/>
            <strong>ชื่อบัญชี:</strong> ${escapeHtml(settings?.bank_account_name || companyNameTH)}<br/>
            <strong>เลขที่บัญชี:</strong> <span style="font-size:13.5px; font-weight:700; letter-spacing:0.3px;">${escapeHtml(settings?.bank_account_number || '-')}</span>
          </div>
          <div style="font-size:11.5px; color:#4b5563; line-height:1.55;">
            ${formatDocMultilineHTML(termsText)}
          </div>
        </div>
      </div>
    `;
        }

        const footerNoteHTML =
            settings?.document_footer_note && settings.document_footer_note.trim()
                ? `<div class="doc-footer-note">${formatDocMultilineHTML(settings.document_footer_note)}</div>`
                : '';

        const signatureImgHTML = settings?.authorized_signature_url
            ? `<img src="${escapeHtml(settings.authorized_signature_url)}" crossorigin="anonymous" alt="Authorized Signature" class="sig-img" />`
            : `<div class="sig-placeholder">(ยังไม่ได้อัปโหลดลายเซ็นผู้มีอำนาจ)</div>`;

        const companyLogoHTML = settings?.company_logo_url
            ? `<div class="company-logo-wrap"><img src="${escapeHtml(settings.company_logo_url)}" crossorigin="anonymous" alt="${escapeHtml(companyNameEN)}" class="company-logo-img" /></div>`
            : '';

        const safeFilename = `${String(doc.doc_number || 'document').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

        return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(meta.thTitle)} - ${escapeHtml(doc.doc_number)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@300;400;500;600;700&family=Noto+Sans+Thai:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
  <script src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js"><\/script>
  <script src="https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js"><\/script>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Be Vietnam Pro', 'Be Vietnam', 'Noto Sans Thai', -apple-system, BlinkMacSystemFont, sans-serif;
      background: #f3f1ed;
      color: #111111;
      font-size: 12px;
      line-height: 1.5;
      font-variant-numeric: tabular-nums;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: #171717;
      color: #ffffff;
      padding: 11px 22px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      border-bottom: 1px solid rgba(255,255,255,0.08);
    }
    .toolbar-title {
      font-weight: 500;
      font-size: 13px;
      letter-spacing: 0.2px;
    }
    .toolbar-actions {
      display: flex;
      gap: 8px;
    }
    .toolbar-btn {
      border: none;
      border-radius: 6px;
      padding: 7px 14px;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .toolbar-btn-primary {
      background: #ffffff;
      color: #111111;
    }
    .toolbar-btn-secondary {
      background: rgba(255,255,255,0.14);
      color: #ffffff;
    }
    .a4-viewport {
      width: 100%;
      display: flex;
      justify-content: center;
      padding: 18px 0;
      overflow: hidden;
    }
    .a4-sheet {
      width: 210mm;
      height: 296mm;
      max-height: 296mm;
      margin: 0 auto;
      background: #ffffff;
      padding: 13mm 15mm 12mm;
      box-shadow: 0 8px 28px rgba(0,0,0,0.08);
      border: 1px solid #e5e5e5;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      page-break-after: avoid;
      break-after: avoid;
      page-break-inside: avoid;
      break-inside: avoid;
      transform-origin: top center;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 18px;
      padding-bottom: 11px;
      border-bottom: 1.5px solid ${meta.accent};
      margin-bottom: 13px;
      flex-shrink: 0;
    }
    .company-block {
      flex: 1.35;
    }
    .company-logo-wrap {
      margin-bottom: 7px;
    }
    .company-logo-img {
      max-height: 38px;
      max-width: 155px;
      object-fit: contain;
      display: block;
    }
    .company-name-th {
      font-size: 14.5px;
      font-weight: 700;
      color: #111111;
      line-height: 1.28;
    }
    .company-name-en {
      font-size: 10.5px;
      font-weight: 500;
      color: #525252;
      margin-bottom: 4px;
      letter-spacing: 0.2px;
    }
    .company-meta {
      font-size: 10.4px;
      color: #525252;
      line-height: 1.48;
    }
    .doc-title-block {
      flex: 1;
      text-align: right;
    }
    .doc-badge {
      display: inline-block;
      font-size: 9px;
      font-weight: 600;
      letter-spacing: 0.9px;
      color: #737373;
      text-transform: uppercase;
      margin-bottom: 3px;
    }
    .doc-title-th {
      font-size: 17px;
      font-weight: 700;
      color: ${meta.accent};
      line-height: 1.22;
      letter-spacing: -0.2px;
    }
    .doc-title-en {
      font-size: 9.5px;
      font-weight: 600;
      color: #737373;
      letter-spacing: 1px;
      margin-bottom: 8px;
    }
    .doc-meta-table {
      margin-left: auto;
      font-size: 10.6px;
      border-collapse: collapse;
    }
    .doc-meta-table td {
      padding: 1.5px 0 1.5px 10px;
    }
    .doc-meta-table td:first-child {
      color: #737373;
      text-align: right;
    }
    .doc-meta-table td:last-child {
      font-weight: 600;
      color: #111111;
      text-align: right;
    }
    .customer-card {
      padding: 0 0 11px;
      border-bottom: 1px solid #e5e5e5;
      margin-bottom: 13px;
      flex-shrink: 0;
    }
    .customer-card-title {
      font-size: 9px;
      font-weight: 600;
      color: #737373;
      text-transform: uppercase;
      letter-spacing: 0.9px;
      margin-bottom: 4px;
    }
    .customer-grid {
      display: grid;
      grid-template-columns: 1.45fr 1fr;
      gap: 14px;
      font-size: 11px;
      line-height: 1.48;
    }
    .items-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 13px;
      flex-shrink: 0;
    }
    .items-table th {
      background: transparent;
      color: #111111;
      font-weight: 600;
      font-size: 10.6px;
      letter-spacing: 0.2px;
      padding: 7px 7px;
      text-align: left;
      border-top: 1.5px solid ${meta.accent};
      border-bottom: 1px solid ${meta.accent};
    }
    .items-table th.num, .items-table td.num {
      text-align: right;
    }
    .items-table th.center, .items-table td.center {
      text-align: center;
    }
    .items-table td {
      padding: 10px 7px;
      border-bottom: 1px solid #e5e5e5;
      vertical-align: top;
      font-size: 11.2px;
    }
    .totals-wrapper {
      display: grid;
      grid-template-columns: 1.02fr 1.18fr;
      gap: 20px;
      align-items: start;
      margin-bottom: 14px;
      flex-shrink: 0;
    }
    .baht-text-box {
      background: #fafafa;
      border-left: 2px solid ${meta.accent};
      padding: 8px 11px;
      font-size: 11px;
    }
    .baht-text-label {
      font-size: 9px;
      color: #737373;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 2px;
    }
    .baht-text-val {
      font-weight: 600;
      font-size: 11.4px;
      color: #111111;
    }
    .vat-note {
      margin-top: 8px;
      font-size: 10px;
      color: #525252;
      line-height: 1.52;
    }
    .totals-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.2px;
    }
    .totals-table td {
      padding: 4.5px 4px;
      border-bottom: 1px solid #ededed;
      color: #262626;
    }
    .totals-table td:last-child {
      text-align: right;
      font-weight: 500;
      white-space: nowrap;
    }
    .totals-table tr.grand-row td {
      background: transparent;
      color: #111111;
      font-weight: 700;
      font-size: 12.4px;
      border-top: 1.5px solid ${meta.accent};
      border-bottom: 1.5px solid ${meta.accent};
      padding: 7px 4px;
    }
    .totals-table tr.installment-head td {
      padding-top: 7px;
      font-weight: 600;
      color: #111111;
      border-bottom: 1px solid #ededed;
    }
    .totals-table tr.installment-sub td {
      padding: 3.5px 4px 3.5px 12px;
      font-size: 10.6px;
      color: #525252;
      border-bottom: 1px dashed #ededed;
    }
    .totals-table tr.installment-net td {
      padding: 5px 4px 6px 12px;
      font-weight: 700;
      font-size: 11.4px;
      color: ${meta.accent};
      border-bottom: 1px solid #d4d4d4;
    }
    .totals-table tr.net-row td {
      color: ${meta.accent};
      font-weight: 700;
      font-size: 12.2px;
      border-bottom: none;
      padding-top: 7px;
    }
    .info-box-section {
      border-top: 1px solid #e5e5e5;
      padding-top: 10px;
      margin-bottom: 12px;
      flex-shrink: 0;
    }
    .section-heading {
      font-size: 9.5px;
      font-weight: 700;
      color: #737373;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      margin-bottom: 5px;
    }
    .bank-grid {
      display: grid;
      grid-template-columns: 1fr 1.25fr;
      gap: 16px;
      font-size: 10.6px;
      color: #262626;
      line-height: 1.52;
    }
    .signatures-row {
      margin-top: auto;
      padding-top: 12px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 18px;
      flex-shrink: 0;
    }
    .sig-box {
      border: 1px solid #d4d4d4;
      border-radius: 4px;
      padding: 10px 16px 9px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      min-height: 104px;
    }
    .sig-title {
      font-size: 10.4px;
      font-weight: 600;
      color: #525252;
      margin-bottom: auto;
    }
    .sig-img {
      max-height: 44px;
      max-width: 155px;
      object-fit: contain;
      margin: 4px 0 2px;
    }
    .sig-placeholder {
      height: 42px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 9.5px;
      color: #a3a3a3;
      font-style: italic;
    }
    .sig-line {
      width: 82%;
      border-top: 1px solid #a3a3a3;
      margin: 4px auto 6px;
    }
    .sig-name {
      font-size: 10.8px;
      font-weight: 600;
      color: #111111;
      display: inline-flex;
      align-items: baseline;
      justify-content: center;
      gap: 2px;
    }
    .sig-blank-line {
      display: inline-block;
      width: 130px;
      border-bottom: 1px solid #a3a3a3;
      height: 1px;
      margin: 0 3px;
    }
    .sig-date-line {
      display: inline-block;
      width: 24px;
      border-bottom: 1px solid #a3a3a3;
      height: 1px;
      margin: 0 3px;
    }
    .sig-role {
      font-size: 9.8px;
      color: #737373;
      margin-top: 3px;
    }
    .doc-footer-note {
      margin-top: 10px;
      padding-top: 6px;
      border-top: 1px solid #ededed;
      text-align: center;
      font-size: 9.5px;
      color: #737373;
      flex-shrink: 0;
    }
    @media print {
      html, body {
        width: 210mm !important;
        height: 296mm !important;
        max-height: 296mm !important;
        overflow: hidden !important;
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      .toolbar { display: none !important; }
      .a4-viewport {
        padding: 0 !important;
        margin: 0 !important;
        width: 210mm !important;
        height: 296mm !important;
        display: block !important;
        overflow: hidden !important;
      }
      .a4-sheet {
        margin: 0 !important;
        border: none !important;
        box-shadow: none !important;
        width: 210mm !important;
        height: 296mm !important;
        max-height: 296mm !important;
        padding: 13mm 15mm 12mm !important;
        transform: none !important;
        overflow: hidden !important;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-title">${escapeHtml(meta.thTitle)} — เลขที่ ${escapeHtml(doc.doc_number)}</div>
    <div class="toolbar-actions">
      <button id="btn-download-pdf" class="toolbar-btn toolbar-btn-primary" onclick="downloadCleanA4PDF()">📥 ดาวน์โหลด PDF (A4 1 หน้า)</button>
      <button class="toolbar-btn toolbar-btn-secondary" onclick="window.print()">🖨️ พิมพ์</button>
      <button class="toolbar-btn toolbar-btn-secondary" onclick="window.close()">ปิด</button>
    </div>
  </div>

  <div class="a4-viewport">
  <div class="a4-sheet">
    <div class="doc-header">
      <div class="company-block">
        ${companyLogoHTML}
        <div class="company-name-th">${escapeHtml(companyNameTH)}</div>
        <div class="company-name-en">${escapeHtml(companyNameEN)} (${escapeHtml(companyBranch)})</div>
        <div class="company-meta">
          ${companyAddress ? `${escapeHtml(companyAddress)}<br/>` : ''}
          ${companyTaxID ? `เลขประจำตัวผู้เสียภาษีอากร: <strong>${escapeHtml(companyTaxID)}</strong>` : ''}${companyTaxID && companyContactLine ? '<br/>' : ''}
          ${companyContactLine}
        </div>
      </div>

      <div class="doc-title-block">
        <div class="doc-badge">${escapeHtml(meta.badge)}</div>
        <div class="doc-title-th">${escapeHtml(meta.thTitle)}</div>
        <div class="doc-title-en">${escapeHtml(meta.enTitle)}</div>
        <table class="doc-meta-table">
          <tr>
            <td>เลขที่เอกสาร:</td>
            <td>${escapeHtml(doc.doc_number)}</td>
          </tr>
          <tr>
            <td>วันที่ออกเอกสาร:</td>
            <td>${escapeHtml(formatDocThaiDate(doc.issue_date))}</td>
          </tr>
          ${doc.due_date ? `<tr><td>${dueDateLabel}:</td><td>${escapeHtml(formatDocThaiDate(doc.due_date))}</td></tr>` : ''}
          <tr>
            <td>รหัสอ้างอิง:</td>
            <td>${escapeHtml(booking?.booking_code || '-')}</td>
          </tr>
        </table>
      </div>
    </div>

    <div class="customer-card">
      <div class="customer-card-title">ข้อมูลลูกค้า (Customer Information)</div>
      <div class="customer-grid">
        <div>
          <div style="font-weight:700; font-size:13.5px; color:#111111;">
            ${escapeHtml(cust.company_name || custPerson || '')} ${cust.branch_name ? `(${escapeHtml(cust.branch_name)})` : ''}
          </div>
          ${custAddress ? `<div style="color:#525252; margin-top:2px;">${escapeHtml(custAddress)}</div>` : ''}
        </div>
        <div style="color:#525252;">
          ${custTaxID ? `<div><strong>เลขประจำตัวผู้เสียภาษี:</strong> ${escapeHtml(custTaxID)}</div>` : ''}
          ${custPerson ? `<div><strong>ผู้ติดต่อ:</strong> ${escapeHtml(custPerson)}</div>` : ''}
          ${custPhone ? `<div><strong>โทรศัพท์:</strong> ${escapeHtml(custPhone)}</div>` : ''}
          ${custEmail ? `<div><strong>อีเมล:</strong> ${escapeHtml(custEmail)}</div>` : ''}
          ${custLegacyContact ? `<div><strong>ติดต่อ:</strong> ${escapeHtml(custLegacyContact)}</div>` : ''}
        </div>
      </div>
    </div>

    <table class="items-table">
      <thead>
        <tr>
          <th class="center" style="width:44px;">ลำดับ</th>
          <th>รายการสินค้า / บริการ (Description)</th>
          <th class="center" style="width:92px;">จำนวน</th>
          <th class="num" style="width:105px;">ราคา/หน่วย</th>
          <th class="num" style="width:115px;">จำนวนเงิน (บาท)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="center">1</td>
          <td>${itemDescHTML}</td>
          <td class="center">${escapeHtml(rowQty)}</td>
          <td class="num">${rowUnitPrice}</td>
          <td class="num"><strong>${rowLineAmount}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals-wrapper">
      <div>
        <div class="baht-text-box">
          <div class="baht-text-label">จำนวนเงินรวมตัวอักษร (Baht in Words)</div>
          <div class="baht-text-val">(${escapeHtml(thaiBahtText(doc.amount_total))})</div>
          ${hasPriorPaymentOnQuotation
                ? `<div style="margin-top:8px; padding-top:8px; border-top:1px dashed #d1d5db; font-size:11.2px; color:#525252; line-height:1.55;">
                   <div><strong>ชำระแล้ว (Paid Amount):</strong> ${formatTHB(priorSettledAmount)} บาท</div>
                   <div><strong>ยอดคงเหลือที่ต้องชำระ:</strong> ${formatTHB(showWHT ? remainingNetAfterPaid : remainingAfterPaid)} บาท${showWHT && remainingWHTAfterPaid > 0 ? ` · หัก ณ ที่จ่าย ${formatTHB(remainingWHTAfterPaid)} บาท` : ''}</div>
                 </div>`
                : isQuotationDepositMode
                    ? `<div style="margin-top:8px; padding-top:8px; border-top:1px dashed #d1d5db; font-size:11.2px; color:#525252; line-height:1.55;">
                   <div><strong>${depositLabelShort}:</strong> ${formatTHB(showWHT ? depositNetPayable : depositAmount)} บาท${showWHT ? ` · หัก ณ ที่จ่าย ${formatTHB(depositWHT)} บาท` : ''}</div>
                   <div><strong>ยอดคงเหลือ:</strong> ${formatTHB(showWHT ? remainingNetPayable : remainingAfterDeposit)} บาท${showWHT ? ` · หัก ณ ที่จ่าย ${formatTHB(remainingWHT)} บาท` : ''}</div>
                 </div>`
                    : ''
            }
        </div>
        <div class="vat-note">
          ${applyVAT
                ? `• ราคานี้รวมภาษีมูลค่าเพิ่ม (VAT) อัตรา ${booking?.vat_rate || 7}% แล้ว`
                : '• กิจการไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม (ไม่เรียกเก็บ VAT 7%)'
            }
          ${showWHT
                ? Number(booking?.wht_rate || 2) === 2
                    ? '<br/>• ผู้ชำระหักภาษี ณ ที่จ่าย ค่าโฆษณา 2% ตามคำสั่งกรมสรรพากร ที่ ท.ป. 4/2528 ข้อ 10 (มาตรา 3 เตรส แห่งประมวลรัษฎากร)'
                    : `<br/>• ผู้ชำระหักภาษี ณ ที่จ่าย ${booking?.wht_rate}% ตามคำสั่งกรมสรรพากร ที่ ท.ป. 4/2528 (มาตรา 3 เตรส แห่งประมวลรัษฎากร)`
                : ''
            }
        </div>
      </div>

      <table class="totals-table">
        <tr>
          <td>รวมเป็นเงิน (Subtotal)</td>
          <td>${formatTHB(showDiscount ? (booking?.total_units || 1) * (booking?.unit_price || 0) : doc.amount_subtotal)}</td>
        </tr>
        ${showDiscount
                ? `<tr><td>ส่วนลด (Discount)</td><td style="color:#dc2626;">-${formatTHB(booking.discount_amount)}</td></tr>
               <tr><td>มูลค่าหลังหักส่วนลด</td><td>${formatTHB(doc.amount_subtotal)}</td></tr>`
                : ''
            }
        ${applyVAT
                ? `<tr><td>ภาษีมูลค่าเพิ่ม (${booking?.vat_rate || 7}%)</td><td>${formatTHB(doc.amount_vat)}</td></tr>`
                : ''
            }
        <tr class="grand-row">
          <td>จำนวนเงินรวมทั้งสิ้น</td>
          <td>${formatTHB(doc.amount_total)} บาท</td>
        </tr>
        ${hasPriorPaymentOnQuotation
                ? `<tr class="installment-head">
                 <td>หัก ยอดชำระแล้ว (Amount Paid)</td>
                 <td>-${formatTHB(priorSettledAmount)} บาท</td>
               </tr>
               <tr class="installment-head">
                 <td>ยอดคงเหลือ (Remaining Balance)</td>
                 <td>${formatTHB(remainingAfterPaid)} บาท</td>
               </tr>
               ${showWHT && remainingAfterPaid > 0 && remainingWHTAfterPaid > 0
                    ? `<tr class="installment-sub">
                        <td>หักภาษี ณ ที่จ่าย ${booking?.wht_rate || 2}%</td>
                        <td>-${formatTHB(remainingWHTAfterPaid)} บาท</td>
                      </tr>
                      <tr class="installment-net">
                        <td>ยอดโอนส่วนที่เหลือสุทธิ (Net Remaining)</td>
                        <td>${formatTHB(remainingNetAfterPaid)} บาท</td>
                      </tr>`
                    : ''
                }`
                : isQuotationDepositMode
                    ? `<tr class="installment-head">
                 <td>${depositLabelShort} (Deposit)</td>
                 <td>${formatTHB(depositAmount)} บาท</td>
               </tr>
               ${showWHT
                        ? `<tr class="installment-sub">
                        <td>หักภาษี ณ ที่จ่าย ${booking?.wht_rate || 2}%</td>
                        <td>-${formatTHB(depositWHT)} บาท</td>
                      </tr>
                      <tr class="installment-net">
                        <td>ยอดโอนมัดจำสุทธิ (Net Deposit)</td>
                        <td>${formatTHB(depositNetPayable)} บาท</td>
                      </tr>`
                        : ''
                    }
               <tr class="installment-head">
                 <td>ยอดคงเหลือ (Remaining Balance)</td>
                 <td>${formatTHB(remainingAfterDeposit)} บาท</td>
               </tr>
               ${showWHT
                        ? `<tr class="installment-sub">
                        <td>หักภาษี ณ ที่จ่าย ${booking?.wht_rate || 2}%</td>
                        <td>-${formatTHB(remainingWHT)} บาท</td>
                      </tr>
                      <tr class="installment-net">
                        <td>ยอดโอนส่วนที่เหลือสุทธิ (Net Remaining)</td>
                        <td>${formatTHB(remainingNetPayable)} บาท</td>
                      </tr>`
                        : ''
                    }`
                    : showWHT
                        ? `<tr>
                   <td style="color:#525252;">หักภาษี ณ ที่จ่าย ${booking?.wht_rate || 2}%</td>
                   <td style="color:#525252;">-${formatTHB(doc.amount_wht)} บาท</td>
                 </tr>
                 <tr class="net-row">
                   <td>${meta.isReceipt ? 'ยอดรับเงินสุทธิ (Net Received)' : 'ยอดชำระสุทธิ (Net Payable)'}</td>
                   <td>${formatTHB(doc.amount_net)} บาท</td>
                 </tr>`
                        : ''
            }
      </table>
    </div>

    ${paymentBlockHTML}

    <div class="signatures-row">
      <div class="sig-box">
        <div class="sig-title">${meta.isReceipt ? 'ผู้จ่ายเงิน / ลูกค้า (Payer)' : 'ผู้อนุมัติสั่งซื้อ / ลูกค้า (Customer Approval)'}</div>
        <div class="sig-placeholder"></div>
        <div class="sig-line"></div>
        <div class="sig-name">(${custPerson ? escapeHtml(custPerson) : '<span class="sig-blank-line"></span>'})</div>
        <div class="sig-role">วันที่ <span class="sig-date-line"></span> / <span class="sig-date-line"></span> / <span class="sig-date-line"></span></div>
      </div>

      <div class="sig-box">
        <div class="sig-title">ในนาม ${escapeHtml(companyNameTH)}</div>
        ${signatureImgHTML}
        <div class="sig-line"></div>
        <div class="sig-name">(${escapeHtml(settings?.authorized_signer_name || 'ผู้มีอำนาจลงนาม')})</div>
        <div class="sig-role">${escapeHtml(settings?.authorized_signer_title || 'ผู้มีอำนาจลงนาม')} | วันที่ ${escapeHtml(formatDocThaiDate(doc.issue_date, true))}</div>
      </div>
    </div>
    ${footerNoteHTML}
  </div>
  </div>
  <script>
    (function fitA4Preview() {
      var sheet = document.querySelector(".a4-sheet");
      var vp = document.querySelector(".a4-viewport");
      if (!sheet || !vp) return;
      function resize() {
        sheet.style.transform = "none";
        vp.style.height = "auto";
        var availW = window.innerWidth - 24;
        var sheetW = sheet.offsetWidth;
        var sheetH = sheet.offsetHeight;
        if (sheetW > 0 && availW < sheetW) {
          var scale = Math.max(0.3, availW / sheetW);
          sheet.style.transform = "scale(" + scale + ")";
          vp.style.height = Math.ceil(sheetH * scale + 24) + "px";
        }
      }
      window.addEventListener("resize", resize);
      window.addEventListener("beforeprint", function () {
        sheet.style.transform = "none";
        vp.style.height = "auto";
      });
      window.addEventListener("afterprint", resize);
      resize();
      window.__resizeA4Preview = resize;
    })();

    async function downloadCleanA4PDF() {
      var btn = document.getElementById("btn-download-pdf");
      var sheet = document.querySelector(".a4-sheet");
      var vp = document.querySelector(".a4-viewport");
      if (!sheet) return;
      if (!window.html2canvas || !window.jspdf || !window.jspdf.jsPDF) {
        alert("กำลังโหลดตัวสร้าง PDF กรุณาลองอีกครั้งในสักครู่");
        return;
      }
      var origText = btn ? btn.textContent : "";
      if (btn) {
        btn.disabled = true;
        btn.textContent = "กำลังสร้างไฟล์ PDF...";
      }
      try {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        var prevTransform = sheet.style.transform;
        var prevVpHeight = vp ? vp.style.height : "";
        var prevShadow = sheet.style.boxShadow;
        var prevBorder = sheet.style.border;
        sheet.style.transform = "none";
        sheet.style.boxShadow = "none";
        sheet.style.border = "none";
        if (vp) vp.style.height = "auto";

        var canvas = await window.html2canvas(sheet, {
          scale: 2.5,
          useCORS: true,
          allowTaint: false,
          backgroundColor: "#ffffff",
          width: sheet.offsetWidth,
          height: sheet.offsetHeight,
          windowWidth: sheet.offsetWidth,
          scrollX: 0,
          scrollY: 0,
        });

        sheet.style.transform = prevTransform;
        sheet.style.boxShadow = prevShadow;
        sheet.style.border = prevBorder;
        if (vp) vp.style.height = prevVpHeight;
        if (window.__resizeA4Preview) window.__resizeA4Preview();

        var imgData = canvas.toDataURL("image/jpeg", 0.96);
        var pdf = new window.jspdf.jsPDF({
          orientation: "portrait",
          unit: "mm",
          format: "a4",
          compress: true,
        });
        pdf.addImage(imgData, "JPEG", 0, 0, 210, 297, undefined, "FAST");
        pdf.save(${JSON.stringify(safeFilename)});
      } catch (err) {
        console.error("PDF generation failed:", err);
        alert("ไม่สามารถสร้างไฟล์ PDF อัตโนมัติได้: " + (err && err.message ? err.message : err));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = origText;
        }
      }
    }
  <\/script>
</body>
</html>`;
    }

    async function openThaiDocumentPDF({ doc, booking, settings }) {
        const win = window.open('', '_blank', 'width=920,height=1050');
        if (win) {
            win.document.open();
            win.document.write(
                `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>กำลังเตรียมเอกสาร...</title></head><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f3f1ed;color:#333;"><div>กำลังเตรียมเอกสาร A4 PDF...</div></body></html>`
            );
            win.document.close();
        }

        const [logoData, sigData] = await Promise.all([
            inlineImageToDataURL(settings?.company_logo_url),
            inlineImageToDataURL(settings?.authorized_signature_url)
        ]);
        const preparedSettings = {
            ...(settings || {}),
            company_logo_url: logoData,
            authorized_signature_url: sigData
        };

        const html = buildThaiDocumentHTML({ doc, booking, settings: preparedSettings });
        if (!win) {
            const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank');
            return;
        }
        win.document.open();
        win.document.write(html);
        win.document.close();
    }

    // ---- Printable Official Thai Quotation PDF (A4, same layout & font as Backoffice) ----
    function openQuotationPrint(booking) {
        if (!booking) return;
        const s = state.settings || {};
        const docs = Array.isArray(booking.documents) ? booking.documents : [];
        const existingDoc = docs.find(d => d.doc_type === 'quotation_billing' || d.doc_type === 'quotation' || d.doc_type === 'billing_full')
            || docs.find(d => !String(d.doc_type || '').startsWith('receipt_'));
        const whtAmount = (!booking.wht_exempt && Number(booking.wht_amount) > 0) ? Number(booking.wht_amount) : 0;
        const totalAmount = Number(booking.total_amount) || 0;
        const doc = existingDoc || {
            doc_type: 'quotation_billing',
            doc_number: booking.booking_code,
            issue_date: toISO(new Date()),
            due_date: toISO(addDays(new Date(), Number(s.quotation_validity_days) || 7)),
            amount_subtotal: Number(booking.subtotal) || 0,
            amount_vat: Number(booking.vat_amount) || 0,
            amount_total: totalAmount,
            amount_wht: whtAmount,
            amount_net: Number(booking.net_payable ?? Math.max(0, totalAmount - whtAmount)) || 0,
            notes: ''
        };
        openThaiDocumentPDF({ doc, booking, settings: s });
    }

    // ---- Printable Official Thai Receipt PDF (A4, Available ONLY after Campaign Status is Confirmed) ----
    function openReceiptPrint(booking) {
        if (!booking) return;
        if (getCustomerCampaignStatus(booking).key !== 'confirmed') return;
        const s = state.settings || {};
        const docs = Array.isArray(booking.documents) ? booking.documents : [];
        const existingReceipt = docs.find(d => d.doc_type === 'receipt_full' || d.doc_type === 'receipt_remaining' || d.doc_type === 'receipt_deposit');
        const totalAmount = Number(booking.total_amount) || 0;
        const whtAmount = (!booking.wht_exempt && Number(booking.wht_rate) > 0)
            ? (Number(booking.wht_credited_amount ?? booking.wht_amount) || 0)
            : 0;
        const netPaid = Number(booking.paid_amount > 0 ? booking.paid_amount : Math.max(0, totalAmount - whtAmount)) || 0;
        const doc = existingReceipt || {
            doc_type: 'receipt_full',
            doc_number: `RC-${booking.booking_code}`,
            issue_date: toISO(new Date()),
            due_date: '',
            amount_subtotal: Number(booking.subtotal) || 0,
            amount_vat: Number(booking.vat_amount) || 0,
            amount_total: totalAmount,
            amount_wht: whtAmount,
            amount_net: netPaid,
            notes: ''
        };
        openThaiDocumentPDF({ doc, booking, settings: s });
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
        const missingDispCount = Math.max(0, state.minDispensers - state.selectedDispenserIds.length);
        const dispValidBadgeHtml = state.dispensers.length > 0
            ? (minDispOk
                ? `<span class="ss-kiosk-valid-badge is-ok">เลือกแล้ว ${state.selectedDispenserIds.length} ตู้ (ครบขั้นต่ำ ✓)</span>`
                : `<span class="ss-kiosk-valid-badge is-warn">เลือกเพิ่มอีก ${missingDispCount} ตู้</span>`)
            : '';
        const effectiveEnd = state.selectedEndMonday || state.selectedStartMonday;
        const currentDurationWeeks = selectedWeeks.length > 0 ? selectedWeeks.length : 1;

        // Dispenser selection pills (Desktop — with clear + / ✓ × toggle state)
        const dispChipsHtml = state.dispensers.map(m => {
            const picked = state.selectedDispenserIds.includes(m.id);
            return `
                <button type="button" class="ss-disp-pill ${picked ? 'selected' : ''}" data-ss-toggle-disp="${escapeHtml(m.id)}">
                    <i class="${picked ? 'fas fa-check' : 'fas fa-plus'}"></i>
                    <span>${escapeHtml(m.name)}</span>
                    ${picked ? '<span class="ss-disp-pill-x" aria-hidden="true">&times;</span>' : ''}
                </button>
            `;
        }).join('');

        // Mobile Date-First: Start-Week tappable cards (2 columns, zero horizontal scroll)
        const mobileWeekCardsHtml = weeks.map(wk => {
            const isPast = wk.start < state.currentMonday;
            const isTooSoon = !isPast && wk.start < (state.minStartMonday || defaultMinStartMondayISO);
            const isStart = state.selectedStartMonday === wk.start;
            const isEnd = Boolean(state.selectedStartMonday) && effectiveEnd === wk.start;
            const inRange = Boolean(state.selectedStartMonday) && wk.start >= state.selectedStartMonday && wk.start <= effectiveEnd;

            // Check if at least one dispenser (or all selected dispensers) is available in this week
            const checkIds = state.selectedDispenserIds.length > 0
                ? state.selectedDispenserIds
                : state.dispensers.map(m => m.id);
            const availCount = checkIds.filter(id => !isMachineWeekUnavailable(id, wk.start)).length;
            const allFull = checkIds.length > 0 && availCount === 0;
            const canTap = !isPast && !isTooSoon && !allFull;

            const rangeTag = inRange
                ? (isStart && isEnd ? 'เลือกแล้ว' : isStart ? 'เริ่ม' : isEnd ? 'สิ้นสุด' : 'ในช่วง')
                : '';

            let statusText = 'ว่าง';
            let statusCls = 'cap-ok';
            if (isPast) {
                statusText = 'ผ่านแล้ว';
                statusCls = 'cap-muted';
            } else if (isTooSoon) {
                statusText = `ล่วงหน้า ${state.advanceBookingDays} วัน`;
                statusCls = 'cap-muted';
            } else if (allFull) {
                statusText = 'เต็ม';
                statusCls = 'cap-muted';
            }

            return `
                <button type="button"
                    class="ss-mweek-card ${inRange ? 'in-range' : ''} ${(isStart || isEnd) ? 'is-edge' : ''} ${!canTap ? 'is-disabled' : ''}"
                    data-ss-mobile-start-week="${escapeHtml(wk.start)}"
                    ${canTap ? '' : 'disabled'}>
                    <div class="ss-mweek-top">
                        <span class="ss-mweek-main">จ. ${escapeHtml(formatThaiDate(wk.start, true))}</span>
                        ${rangeTag ? `<span class="ss-mweek-tag">${rangeTag}</span>` : ''}
                    </div>
                    <div class="ss-mweek-sub">– อา. ${escapeHtml(formatThaiDate(wk.end, true))}</div>
                    <div class="ss-mweek-foot">
                        <span class="ss-cap-badge ${statusCls}">${escapeHtml(statusText)}</span>
                    </div>
                </button>
            `;
        }).join('');

        // Mobile Full-Width Kiosk Availability Cards (react live to selected weeks!)
        const checkWeeksForKiosks = selectedWeeks.length > 0
            ? selectedWeeks
            : [{ start: state.minStartMonday || defaultMinStartMondayISO }];

        const mobileKioskCardsHtml = state.dispensers.map(m => {
            const picked = state.selectedDispenserIds.includes(m.id);
            const pastEnd = checkWeeksForKiosks.some(wk => isMachineWeekPastEndDate(m.id, wk.start));
            const fullAny = checkWeeksForKiosks.some(wk => isMachineWeekUnavailable(m.id, wk.start));

            const ownCodes = [];
            checkWeeksForKiosks.forEach(wk => {
                myBookingsForMachineWeek(m.id, wk.start).forEach(b => {
                    if (!ownCodes.includes(b.booking_code)) ownCodes.push(b.booking_code);
                });
            });

            const availBadgeHtml = pastEnd
                ? `<span class="ss-kiosk-avail is-muted">สิ้นสุดบริการ</span>`
                : fullAny
                    ? `<span class="ss-kiosk-avail is-muted">เต็ม</span>`
                    : `<span class="ss-kiosk-avail is-ok">ว่าง</span>`;

            const metaParts = [];
            if (m.location_type) metaParts.push(m.location_type);
            if (m.published_end_date) metaParts.push(`เปิดถึง ${formatThaiDate(m.published_end_date, true)}`);

            return `
                <div class="ss-kiosk-card ${picked ? 'selected' : ''} ${fullAny ? 'is-unavail' : ''}"
                    role="button" tabindex="0"
                    data-ss-toggle-disp="${escapeHtml(m.id)}"
                    aria-pressed="${picked ? 'true' : 'false'}">
                    <div class="ss-kiosk-card-main">
                        <div class="ss-kiosk-card-title">${escapeHtml(m.name)}</div>
                        ${metaParts.length > 0 ? `<div class="ss-kiosk-card-meta">${escapeHtml(metaParts.join(' · '))}</div>` : ''}
                        ${ownCodes.length > 0 ? `
                            <div class="ss-kiosk-card-own">
                                <span class="ss-own-chip" data-ss-jump-code="${escapeHtml(ownCodes[0])}">★ แคมเปญของคุณ (${escapeHtml(ownCodes[0])})</span>
                            </div>
                        ` : ''}
                    </div>
                    <div class="ss-kiosk-card-right">
                        ${availBadgeHtml}
                        <span class="ss-kiosk-toggle-pill ${picked ? 'is-selected' : ''}">
                            ${picked ? '<i class="fas fa-check"></i> เลือกแล้ว <span class="ss-kiosk-x">&times;</span>' : '<i class="fas fa-plus"></i> เลือก'}
                        </span>
                    </div>
                </div>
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
                const isPastEnd = isMachineWeekPastEndDate(m.id, wk.start);
                const isFull = isMachineWeekUnavailable(m.id, wk.start);
                const isPast = wk.start < state.currentMonday;
                const isTooSoon = !isPast && wk.start < (state.minStartMonday || defaultMinStartMondayISO);
                const inRange = pickedMachine && Boolean(state.selectedStartMonday) && wk.start >= state.selectedStartMonday && wk.start <= effectiveEnd;
                const ownBookings = myBookingsForMachineWeek(m.id, wk.start);
                const selectable = isWeekSelectable(wk.start);
                const capCls = isPastEnd ? 'cap-muted' : (isFull ? 'cap-full' : 'cap-ok');

                const ownTags = ownBookings.map(b => `
                    <span class="ss-own-chip" data-ss-jump-code="${escapeHtml(b.booking_code)}" title="คลิกเพื่อจัดการแคมเปญของคุณ">
                        ★ แคมเปญของคุณ (${escapeHtml(b.booking_code)})
                    </span>
                `).join('');

                return `
                    <td class="ss-simple-cell ${inRange ? 'in-range' : ''} ${isFull && !isPastEnd ? 'is-full' : ''} ${isPast || isTooSoon || isPastEnd ? 'is-past' : ''} ${selectable ? 'is-clickable' : ''}"
                        ${selectable ? `data-ss-pick-week="${escapeHtml(wk.start)}"` : ''}>
                        <span class="ss-cap-badge ${capCls}">
                            ${isPast ? 'ผ่านแล้ว' : isTooSoon ? `ล่วงหน้า ${state.advanceBookingDays} วัน` : isPastEnd ? 'สิ้นสุดบริการ' : (isFull ? 'เต็ม' : 'ว่าง')}
                        </span>
                        ${ownTags}
                    </td>
                `;
            }).join('');

            return `
                <tr class="${pickedMachine ? '' : 'is-dimmed'}">
                    <td class="ss-simple-sticky">
                        <strong>${escapeHtml(m.name)}</strong>
                        <small>${escapeHtml(m.location_type || '')}${m.published_end_date ? ` · เปิดถึง ${escapeHtml(formatThaiDate(m.published_end_date, true))}` : ''}</small>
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

            <div class="ss-step-intro ss-desktop-step-intro">
                <span class="ss-step-kicker">${isEditing ? 'Edit Campaign' : 'Step 1: Campaign Planning'}</span>
                <h4>${isEditing ? 'แก้ไขรายละเอียดแคมเปญของคุณ' : 'เลือกตู้และช่วงสัปดาห์ที่ต้องการออกอากาศ (จันทร์ – อาทิตย์)'}</h4>
                <p>${step1IntroDesc}</p>
                <div class="ss-step-note">* สล็อตโฆษณาจะไม่ถูกจองจนกว่าจะหลักฐานชำระเงินเต็มจำนวนและวีดีโอโฆษณาถูกอัพโหลดแล้วเท่านั้น</div>
            </div>

            ${!isEditingPaid ? `
            <div class="ss-mobile-notice-bar">
                <i class="fas fa-info-circle"></i>
                <span>จองล่วงหน้าอย่างน้อย ${state.advanceBookingDays} วัน • ใบเสนอราคาอายุ ${state.submissionDeadlineDays} วัน (สล็อตจะถูกล็อกหลังแนบสลิปและอัปโหลดวิดีโอครบถ้วน)</span>
            </div>
            ` : `
            <div class="ss-mobile-notice-bar">
                <i class="fas fa-lock"></i>
                <span>แคมเปญนี้ชำระเงินแล้ว ตู้และวันออกอากาศถูกล็อคไว้แล้ว แก้ไขได้เฉพาะข้อมูลแคมเปญและผู้ติดต่อ</span>
            </div>
            `}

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
            <!-- 1A-DESKTOP: Classic 6-Week Matrix Layout (>= 768px) -->
            <div class="ss-card-simple ss-plan-card ss-desktop-planner">
                <div class="ss-plan-section-head ss-plan-head-between">
                    <div style="display:flex;align-items:center;gap:0.65rem;">
                        <span class="ss-sec-num">1</span>
                        <div class="ss-plan-section-title">เลือกตู้จุดติดตั้ง (ขั้นต่ำ ${state.minDispensers} ตู้)</div>
                    </div>
                    ${dispValidBadgeHtml}
                </div>
                <div class="ss-plan-toolbar">
                    <div class="ss-disp-row">
                        ${dispChipsHtml || '<span class="ss-muted">ยังไม่มีตู้เปิดให้บริการ</span>'}
                    </div>
                </div>

                ${state.dispensers.length > 0 && !minDispOk ? `<div class="ss-inline-error" style="margin-bottom:0.65rem;">กรุณาเลือกอย่างน้อย ${state.minDispensers} ตู้</div>` : ''}

                <div class="ss-plan-divider"></div>

                <div class="ss-plan-section-head">
                    <span class="ss-sec-num">2</span>
                    <div>
                        <div class="ss-plan-section-title">เลือกระยะเวลาแคมเปญ (จันทร์ – อาทิตย์)</div>
                    </div>
                </div>

                <div class="ss-cal-nav-bar">
                    <span class="ss-cal-guide"><i class="far fa-hand-pointer"></i> คลิกสัปดาห์เริ่มต้น และคลิกสัปดาห์สิ้นสุดบนตาราง</span>
                    <div class="ss-btn-group ss-cal-nav-btns">
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="-4">‹ ก่อนหน้า</button>
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="0">สัปดาห์แรกที่จองได้</button>
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="4">ถัดไป ›</button>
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
                        <button type="button" class="ss-clear-link" data-ss-clear-weeks>ล้างวันที่</button>
                    </div>
                ` : `
                    <div class="ss-picked-hint">แตะเลือกอย่างน้อย 1 สัปดาห์ด้านบนเพื่อคำนวณราคา</div>
                `}
                ${capIssues.length > 0 ? `<div class="ss-inline-error">⚠️ สล็อตไม่พอ: ${escapeHtml(capIssues.join(' | '))}</div>` : ''}
            </div>

            <!-- 1A-MOBILE: Date-First / Card-Based Selector (< 768px) -->
            <div class="ss-mobile-planner">
                <div class="ss-card-simple ss-mcard">
                    <div class="ss-plan-section-head">
                        <span class="ss-sec-num">1</span>
                        <div>
                            <div class="ss-plan-section-title">เลือกสัปดาห์เริ่ม &amp; ระยะเวลา (จ.–อา.)</div>
                            <div class="ss-mcard-sub">แตะเลือกสัปดาห์เริ่มต้น แล้วปรับจำนวนสัปดาห์ได้ด้านล่าง</div>
                        </div>
                    </div>

                    <div class="ss-mweek-nav">
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="-4">‹ ก่อนหน้า</button>
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="0">สัปดาห์แรกที่จองได้</button>
                        <button type="button" class="ss-btn-ghost" data-ss-shift-weeks="4">ถัดไป ›</button>
                    </div>

                    <div class="ss-mweek-grid">
                        ${mobileWeekCardsHtml}
                    </div>

                    <div class="ss-duration-bar">
                        <div class="ss-duration-label">
                            <strong>จำนวนสัปดาห์</strong>
                            <span>${selectedWeeks.length > 0 ? `จ. ${escapeHtml(formatThaiDate(selectedWeeks[0].start, true))} – อา. ${escapeHtml(formatThaiDate(selectedWeeks[selectedWeeks.length - 1].end, true))}` : 'เลือกสัปดาห์เริ่มด้านบนก่อน'}</span>
                        </div>
                        <div class="ss-duration-controls">
                            <button type="button" class="ss-dur-btn" id="ss-dur-minus" aria-label="ลดจำนวนสัปดาห์" ${selectedWeeks.length <= 1 ? 'disabled' : ''}>−</button>
                            <span class="ss-dur-val">${selectedWeeks.length > 0 ? `${currentDurationWeeks} สัปดาห์` : '0 สัปดาห์'}</span>
                            <button type="button" class="ss-dur-btn" id="ss-dur-plus" aria-label="เพิ่มจำนวนสัปดาห์" ${currentDurationWeeks >= 12 ? 'disabled' : ''}>+</button>
                        </div>
                    </div>
                </div>

                <div class="ss-card-simple ss-mcard" style="margin-top: 0.75rem;">
                    <div class="ss-plan-section-head ss-plan-head-between">
                        <div style="display:flex;align-items:center;gap:0.55rem;">
                            <span class="ss-sec-num">2</span>
                            <div class="ss-plan-section-title">เลือกตู้จุดติดตั้ง (ขั้นต่ำ ${state.minDispensers} ตู้)</div>
                        </div>
                        ${dispValidBadgeHtml}
                    </div>

                    <div class="ss-kiosk-card-list">
                        ${mobileKioskCardsHtml || '<span class="ss-muted">ยังไม่มีตู้เปิดให้บริการ</span>'}
                    </div>

                    ${selectedWeeks.length > 0 ? `
                        <div class="ss-picked-banner">
                            <div>
                                <i class="fas fa-check-circle"></i>
                                <strong>ช่วงที่เลือก:</strong> จ. ${escapeHtml(formatThaiDate(selectedWeeks[0].start, true))} – อา. ${escapeHtml(formatThaiDate(selectedWeeks[selectedWeeks.length - 1].end, true))}
                                (<strong>${fin.weeksCount} สัปดาห์</strong> × <strong>${fin.dispCount} ตู้</strong> × <strong>${fin.slots} สล็อต</strong>)
                            </div>
                            <button type="button" class="ss-clear-link" data-ss-clear-weeks>ล้างวันที่</button>
                        </div>
                    ` : `
                        <div class="ss-picked-hint">แตะเลือกสัปดาห์เริ่มต้นด้านบนเพื่อคำนวณราคา</div>
                    `}
                    ${capIssues.length > 0 ? `<div class="ss-inline-error">⚠️ ${escapeHtml(capIssues.join(' | '))}</div>` : ''}
                </div>
            </div>
            `}

            <!-- 1B. Customer Type Selector + Required Brand/Campaign & Dynamic Form -->
            <div class="ss-card-simple" style="margin-top: 0.9rem;">
                <div class="ss-plan-section-head" style="margin-bottom:0.85rem;">
                    <span class="ss-sec-num">${isEditingPaid ? '2' : '3'}</span>
                    <div>
                        <div class="ss-plan-section-title">ข้อมูลสำหรับออกใบเสนอราคา</div>
                    </div>
                </div>

                <div style="margin-bottom: 1rem;">
                    <span class="ss-mini-label" style="display:block;margin-bottom:0.45rem;">เลือกประเภทผู้ซื้อ * ${isEditingPaid ? '<small style="color:#666;font-weight:500;">(ล็อคหลังชำระเงิน)</small>' : ''}</span>
                    <div class="ss-pay-type-pills ss-segmented-control" style="margin-bottom: 0;">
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
                    <div class="ss-form-grid ss-corp-expand">
                        <div class="ss-field">
                            <label>ชื่อบริษัท (ตามหนังสือรับรอง) *</label>
                            <input type="text" class="ss-input" data-ss-field="company_name" placeholder="เช่น บริษัท เอบีซี จำกัด" value="${escapeHtml(f.company_name)}">
                        </div>
                        <div class="ss-field">
                            <label>เลขประจำตัวผู้เสียภาษี 13 หลัก *</label>
                            <input type="text" inputmode="numeric" class="ss-input" data-ss-field="tax_id" placeholder="01055XXXXXXXX" value="${escapeHtml(f.tax_id)}">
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
                            <input type="tel" inputmode="tel" autocomplete="tel" class="ss-input" data-ss-field="contact_phone" placeholder="08X-XXX-XXXX" value="${escapeHtml(f.contact_phone)}">
                        </div>
                        <div class="ss-field">
                            <label>อีเมล * <small>(รับรายงานผล &amp; Link เพื่อเปิดดูแคมเปญภายหลัง)</small></label>
                            <input type="email" inputmode="email" autocomplete="email" class="ss-input" data-ss-field="contact_email" placeholder="marketing@company.com" value="${escapeHtml(f.contact_email)}">
                        </div>
                    </div>
                    <div style="margin-top:0.75rem;font-size:0.84rem;color:#9f4c40;font-weight:600;background:#faf0ee;padding:0.6rem 0.85rem;border-radius:10px;">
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
                            <input type="tel" inputmode="tel" autocomplete="tel" class="ss-input" data-ss-field="contact_phone" placeholder="08X-XXX-XXXX" value="${escapeHtml(f.contact_phone)}">
                        </div>
                        <div class="ss-field ss-field-full">
                            <label>อีเมล * <small>(ใช้รับรายงานผล &amp; Link เพื่อเปิดดูแคมเปญภายหลัง)</small></label>
                            <input type="email" inputmode="email" autocomplete="email" class="ss-input" data-ss-field="contact_email" placeholder="you@email.com" value="${escapeHtml(f.contact_email)}">
                        </div>
                    </div>
                `}
            </div>

            <div class="ss-mobile-inline-contact">
                <button type="button" class="ss-direct-contact-link" data-ss-open-contact>
                    <i class="fas fa-headset"></i> ต้องการปรึกษาทีมงานโดยตรง?
                </button>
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
                    ${(!isPaymentLocked(b) && (b.payment_status !== 'paid' || state.editingPaymentId > 0)) ? `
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
                            <i class="${isPaymentLocked(b) ? 'fas fa-lock' : 'fas fa-check-circle'}"></i>
                            ${getCustomerCampaignStatus(b).key === 'confirmed'
                ? 'แคมเปญของคุณได้รับการยืนยัน (Confirmed) เรียบร้อยแล้ว'
                : b.payment_confirmed
                    ? 'หลักฐานการชำระเงินของคุณได้รับการยืนยันจากทีมงานเรียบร้อยแล้ว — ไม่สามารถแก้ไขหรือลบได้'
                    : getCustomerCampaignStatus(b).key === 'pending'
                        ? 'ส่งหลักฐานการชำระเงินและวิดีโอครบแล้ว — สถานะ: Pending (รอทีมงานยืนยัน)'
                        : 'ส่งหลักฐานการชำระเงินแล้ว! ขั้นตอนต่อไป: อัปโหลดวิดีโอโฆษณา 15 วินาทีใน Step 3'}
                        </div>
                        ${!isPaymentLocked(b) && payments.length > 0 ? `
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
                    ${isVideoLocked(b) ? `
                        <div class="ss-paid-banner">
                            <i class="fas fa-lock"></i>
                            ${getCustomerCampaignStatus(b).key === 'confirmed'
                        ? 'แคมเปญได้รับการยืนยัน (Confirmed) เรียบร้อยแล้ว — ไม่สามารถแก้ไขไฟล์วิดีโอได้ หากต้องการเปลี่ยนแปลงกรุณาติดต่อทีมงาน Bare Minimum'
                        : 'วิดีโอโฆษณาของคุณได้รับการยืนยันจากทีมงานเรียบร้อยแล้ว — ไม่สามารถแก้ไขหรือลบไฟล์วิดีโอได้ หากต้องการเปลี่ยนแปลงกรุณาติดต่อทีมงาน Bare Minimum'}
                        </div>
                        <div style="margin-top: 0.9rem; padding: 0.8rem 1rem; border-radius: 12px; background: #f0fdf4; border: 1px solid #bbf7d0; color: #065f46; font-size: 0.88rem; line-height: 1.5; display: flex; align-items: flex-start; gap: 0.55rem;">
                            <i class="fab fa-line" style="font-size: 1.15rem; margin-top: 2px; color: #06c755; flex-shrink: 0;"></i>
                            <div>
                                <strong>ต้องการโปรโมทแคมเปญบน LINE OA ของ Bare Minimum?</strong><br>
                                กรุณาติดต่อทีมงาน Bare Minimum ได้ที่ <a href="mailto:hello@bareminimum.co.th" style="color:#047857;font-weight:700;text-decoration:underline;">hello@bareminimum.co.th</a>
                            </div>
                        </div>
                        <button type="button" class="btn btn-primary btn-full" style="margin-top: 1rem;" data-ss-goto="4">
                            ${getCustomerCampaignStatus(b).key === 'confirmed' ? 'ดูสถานะแคมเปญ &amp; ใบเสร็จรับเงิน →' : 'ดูสถานะแคมเปญ (Your Campaign Status) →'}
                        </button>
                    ` : `
                        ${videoReady ? `
                            <div class="ss-video-status-banner">
                                <i class="fas fa-check-circle"></i>
                                <div>
                                    <strong>อัปโหลดวิดีโอเรียบร้อยแล้ว</strong>
                                    <span>คุณสามารถเปลี่ยนไฟล์วิดีโอได้จนกว่าทีมงานจะยืนยันแคมเปญ</span>
                                </div>
                            </div>
                        ` : ''}

                        <div class="ss-upload-hero">
                            <div class="ss-upload-prompt">
                                ${state.videoDraftName ? `🎬 ${escapeHtml(state.videoDraftName)}` : 'เลือกไฟล์วิดีโอโฆษณาของคุณ (.mp4 เท่านั้น)'}
                            </div>
                            <label class="ss-upload-cta">
                                <i class="fas fa-cloud-upload-alt"></i>
                                ${state.uploadingVideo ? 'กำลังอัปโหลดวิดีโอ...' : (state.videoDraftURL ? 'เปลี่ยนไฟล์วิดีโอใหม่ (.mp4)' : 'เลือกไฟล์วิดีโอ .mp4 เพื่ออัปโหลด')}
                                <input type="file" id="ss-video-file" accept=".mp4,video/mp4" hidden ${state.uploadingVideo ? 'disabled' : ''}>
                            </label>
                        </div>

                        <div style="margin-top: 0.9rem; padding: 0.8rem 1rem; border-radius: 12px; background: #f0fdf4; border: 1px solid #bbf7d0; color: #065f46; font-size: 0.88rem; line-height: 1.5; display: flex; align-items: flex-start; gap: 0.55rem;">
                            <i class="fab fa-line" style="font-size: 1.15rem; margin-top: 2px; color: #06c755; flex-shrink: 0;"></i>
                            <div>
                                <strong>ต้องการโปรโมทแคมเปญบน LINE OA ของ Bare Minimum?</strong><br>
                                กรุณาติดต่อทีมงาน Bare Minimum ได้ที่ <a href="mailto:hello@bareminimum.co.th" style="color:#047857;font-weight:700;text-decoration:underline;">hello@bareminimum.co.th</a>
                            </div>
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
            const canEditVideo = !isVideoLocked(b);
            const canEditPayment = !isPaymentLocked(b);
            statusBannerHtml = `
                <div class="ss-golive-box" style="margin-top:0;margin-bottom:1rem;background:#fef2f2;border-color:#fca5a5;color:#991b1b;">
                    <i class="fas fa-exclamation-triangle" style="color:#dc2626;"></i>
                    <div>
                        <span class="ss-pill" style="background:#fee2e2;color:#b91c1c;margin-bottom:0.45rem;">Issue Found</span>
                        <strong style="color:#991b1b;">พบปัญหาที่ต้องแก้ไขก่อนนำแคมเปญขึ้นจอ</strong>
                        <span>${escapeHtml(reviewNotes || 'ทีมงานตรวจพบข้อมูลหรือไฟล์ที่ต้องแก้ไข กรุณาตรวจสอบและอัปโหลดใหม่อีกครั้ง หรือติดต่อทีมงานที่ hello@bareminimum.co.th')}</span>
                        ${(canEditVideo || canEditPayment) ? `
                        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.75rem;">
                            ${canEditVideo ? `<button type="button" class="btn btn-primary btn-sm" data-ss-goto="3">อัปโหลดวิดีโอใหม่ (Step 3)</button>` : ''}
                            ${canEditPayment ? `<button type="button" class="ss-btn-ghost" data-ss-goto="2">ตรวจสอบการชำระเงิน (Step 2)</button>` : ''}
                        </div>` : ''}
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
                    <button type="button" class="ss-btn-ghost" data-ss-goto="3">${isVideoLocked(b) ? '← ดูรายละเอียดวิดีโอ' : '← กลับไปแก้ไขวิดีโอ'}</button>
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
    const MOBILE_STEP_TITLES = {
        1: 'Step 1/4: เลือกตู้ & สัปดาห์',
        2: 'Step 2/4: ชำระเงิน & แนบหลักฐาน',
        3: 'Step 3/4: อัปโหลดวิดีโอ 15 วิ',
        4: 'Step 4/4: สถานะแคมเปญ'
    };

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

        // Update mobile connecting progress line & active step caption
        const pct = Math.max(0, Math.min(100, ((state.currentStep - 1) / 3) * 100));
        stepper.style.setProperty('--ss-progress', `${pct}%`);
        const mobileCaption = document.getElementById('ss-mobile-step-caption');
        if (mobileCaption) {
            mobileCaption.textContent = MOBILE_STEP_TITLES[state.currentStep] || MOBILE_STEP_TITLES[1];
        }
    }

    let lastRenderedStep = null;

    function render() {
        const body = document.getElementById('ss-modal-body');
        if (!body) return;

        renderMyDrawer();
        updateStepperUI();

        // Mobile-only unpinned title header that scrolls naturally with the content
        const mobileHeroHtml = `
            <div class="ss-mobile-scroll-header">
                <h3>เริ่มแคมเปญกับ Bare Minimum ใน 4 ขั้นตอน</h3>
                <p>เช็คสล็อตว่าง · จองช่วงเวลา · ชำระเงิน · อัปโหลดวิดีโอ 15 วิ · ติดตามสถานะได้เองในที่เดียว</p>
            </div>
        `;

        let alertsHtml = '';
        if (state.errorMsg) {
            alertsHtml += `<div class="ss-alert ss-alert-error"><i class="fas fa-exclamation-circle"></i> <span>${escapeHtml(state.errorMsg)}</span></div>`;
        }
        if (state.successMsg) {
            alertsHtml += `<div class="ss-alert ss-alert-success"><i class="fas fa-check-circle"></i> <span>${escapeHtml(state.successMsg)}</span></div>`;
        }

        if (state.loading) {
            body.innerHTML = `${mobileHeroHtml}${alertsHtml}<div class="ss-loading-state"><i class="fas fa-spinner fa-spin"></i> กำลังโหลดตารางสล็อตว่าง...</div>`;
            return;
        }

        let html = '';
        if (state.currentStep === 1) html = renderStep1();
        else if (state.currentStep === 2) html = renderStep2();
        else if (state.currentStep === 3) html = renderStep3();
        else html = renderStep4();

        body.innerHTML = mobileHeroHtml + alertsHtml + html;
        if (lastRenderedStep !== state.currentStep) {
            body.scrollTop = 0;
            lastRenderedStep = state.currentStep;
        }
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
            const toggleFn = () => {
                const id = btn.getAttribute('data-ss-toggle-disp');
                if (state.selectedDispenserIds.includes(id)) {
                    state.selectedDispenserIds = state.selectedDispenserIds.filter(x => x !== id);
                } else {
                    state.selectedDispenserIds = [...state.selectedDispenserIds, id];
                }
                render();
            };
            btn.addEventListener('click', toggleFn);
            if (btn.tagName !== 'BUTTON') {
                btn.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleFn();
                    }
                });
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

        // Mobile Date-First Start-Week Picker + Duration Stepper
        body.querySelectorAll('[data-ss-mobile-start-week]').forEach(btn => {
            btn.addEventListener('click', () => {
                const wk = btn.getAttribute('data-ss-mobile-start-week');
                if (!wk) return;
                const curWeeks = getSelectedWeeksList().length || 1;
                state.selectedStartMonday = wk;
                state.selectedEndMonday = toISO(addDays(parseISO(wk), (curWeeks - 1) * 7));
                render();
            });
        });

        const durMinus = body.querySelector('#ss-dur-minus');
        if (durMinus) {
            durMinus.addEventListener('click', () => {
                if (!state.selectedStartMonday) return;
                const curWeeks = getSelectedWeeksList().length || 1;
                const nextWeeks = Math.max(1, curWeeks - 1);
                state.selectedEndMonday = toISO(addDays(parseISO(state.selectedStartMonday), (nextWeeks - 1) * 7));
                render();
            });
        }

        const durPlus = body.querySelector('#ss-dur-plus');
        if (durPlus) {
            durPlus.addEventListener('click', () => {
                if (!state.selectedStartMonday) {
                    const firstStart = state.minStartMonday || defaultMinStartMondayISO;
                    state.selectedStartMonday = firstStart;
                    state.selectedEndMonday = firstStart;
                    render();
                    return;
                }
                const curWeeks = getSelectedWeeksList().length || 1;
                const nextWeeks = Math.min(12, curWeeks + 1);
                state.selectedEndMonday = toISO(addDays(parseISO(state.selectedStartMonday), (nextWeeks - 1) * 7));
                render();
            });
        }

        body.querySelectorAll('[data-ss-clear-weeks], #ss-clear-weeks').forEach(btn => {
            btn.addEventListener('click', () => {
                state.selectedStartMonday = '';
                state.selectedEndMonday = '';
                render();
            });
        });

        body.querySelectorAll('[data-ss-open-contact]').forEach(btn => {
            btn.addEventListener('click', openDirectContactModal);
        });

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
                if (!file.name.toLowerCase().endsWith('.mp4')) {
                    state.errorMsg = 'รองรับเฉพาะไฟล์วิดีโอ .mp4 เท่านั้น';
                    e.target.value = '';
                    render();
                    return;
                }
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

    let savedPageScrollY = 0;

    function lockBodyScrollForModal() {
        savedPageScrollY = window.scrollY || window.pageYOffset || 0;
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
        document.body.style.position = 'fixed';
        document.body.style.top = `-${savedPageScrollY}px`;
        document.body.style.left = '0';
        document.body.style.right = '0';
        document.body.style.width = '100%';
    }

    function unlockBodyScrollForModal() {
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.left = '';
        document.body.style.right = '';
        document.body.style.width = '';
        if (savedPageScrollY > 0) {
            window.scrollTo(0, savedPageScrollY);
        }
    }

    function openDirectContactModal() {
        closeModal();
        const contactModal = document.getElementById('modal-partner');
        if (contactModal) {
            contactModal.classList.add('active');
            document.body.style.overflow = 'hidden';
        }
    }

    function openModal() {
        const modal = document.getElementById('modal-self-service');
        if (!modal) return;
        state.isOpen = true;
        state.errorMsg = '';
        state.successMsg = '';
        state.showMyDrawer = false;
        lockBodyScrollForModal();
        modal.classList.add('active');
        loadAvailabilityAndMyBookings();
    }

    function closeModal() {
        const modal = document.getElementById('modal-self-service');
        if (!modal) return;
        state.isOpen = false;
        modal.classList.remove('active');
        unlockBodyScrollForModal();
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
            directBtn.addEventListener('click', openDirectContactModal);
        }
        modal.querySelectorAll('[data-ss-open-contact]').forEach(btn => {
            btn.addEventListener('click', openDirectContactModal);
        });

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
