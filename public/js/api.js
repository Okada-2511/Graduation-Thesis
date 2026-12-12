/**
 * @file api.js
 * @description Lớp giao tiếp API phía Client (PortalAPI) cho Hệ thống Trung gian Bồi thường Bảo hiểm (Claim Portal).
 *              Chỉ sử dụng dữ liệu thực từ máy chủ Backend & PostgreSQL; bao bọc toàn bộ các lời gọi HTTP (fetch)
 *              và LocalStorage trong khối try-catch rõ ràng.
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

(function (window) {
    'use strict';

    // Khóa lưu trữ phiên đăng nhập trong LocalStorage
    const STORAGE_KEYS = {
        TOKEN: 'affina_portal_token',
        USER: 'affina_portal_user'
    };

    /**
     * Đọc dữ liệu an toàn từ LocalStorage
     * @param {string} key Khóa lưu trữ
     * @param {*} defaultValue Giá trị mặc định
     * @returns {*}
     */
    function safeGetStorage(key, defaultValue = null) {
        try {
            const raw = window.localStorage.getItem(key);
            if (raw === null || raw === undefined) return defaultValue;
            try {
                return JSON.parse(raw);
            } catch {
                return raw;
            }
        } catch (error) {
            console.warn(`[PortalAPI] Không thể đọc LocalStorage (${key}):`, error.message);
            return defaultValue;
        }
    }

    /**
     * Ghi dữ liệu an toàn vào LocalStorage
     * @param {string} key Khóa lưu trữ
     * @param {*} value Giá trị cần lưu
     */
    function safeSetStorage(key, value) {
        try {
            const serialized = typeof value === 'string' ? value : JSON.stringify(value);
            window.localStorage.setItem(key, serialized);
        } catch (error) {
            console.warn(`[PortalAPI] Không thể ghi LocalStorage (${key}):`, error.message);
        }
    }

    /**
     * Xóa dữ liệu an toàn khỏi LocalStorage
     * @param {string} key Khóa lưu trữ
     */
    function safeRemoveStorage(key) {
        try {
            window.localStorage.removeItem(key);
        } catch (error) {
            console.warn(`[PortalAPI] Không thể xóa LocalStorage (${key}):`, error.message);
        }
    }

    /**
     * Chuẩn hóa tên trường dữ liệu từ PostgreSQL (lowercase) sang PascalCase / camelCase thống nhất
     * @param {Object} row Dòng dữ liệu thô từ API
     * @returns {Object}
     */
    function normalizeRecord(row) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
        const map = {
            accountid: 'AccountID',
            account_id: 'AccountID',
            username: 'Username',
            email: 'Email',
            roleid: 'RoleID',
            role_id: 'RoleID',
            rolename: 'RoleName',
            roledescription: 'RoleDescription',
            rolestatus: 'RoleStatus',
            permissions: 'Permissions',
            rolepermissions: 'RolePermissions',
            role_permissions: 'RolePermissions',
            custompermissions: 'CustomPermissions',
            custom_permissions: 'CustomPermissions',
            effectivepermissions: 'EffectivePermissions',
            hascustompermissions: 'HasCustomPermissions',
            employeeid: 'EmployeeID',
            employee_id: 'EmployeeID',
            customer_id: 'customer_id',
            fullname: 'FullName',
            phone: 'Phone',
            department: 'Department',
            accountstatus: 'AccountStatus',
            createdat: 'CreatedAt',
            lastlogin: 'LastLogin',
            claimid: 'ClaimID',
            claim_id: 'ClaimID',
            claimnumber: 'ClaimNumber',
            claimtype: 'ClaimType',
            claimdate: 'ClaimDate',
            incidentdate: 'IncidentDate',
            claimamount: 'ClaimAmount',
            approvedamount: 'ApprovedAmount',
            rejectedamount: 'RejectedAmount',
            requestedamount: 'RequestedAmount',
            eligibleamount: 'EligibleAmount',
            claimstatus: 'ClaimStatus',
            description: 'Description',
            receivedchannel: 'ReceivedChannel',
            createdby: 'CreatedBy',
            created_by: 'CreatedBy',
            assignedto: 'AssignedTo',
            insurerclaimref: 'InsurerClaimRef',
            policyid: 'PolicyID',
            policy_id: 'PolicyID',
            policynumber: 'PolicyNumber',
            insurerpolicynumber: 'InsurerPolicyNumber',
            startdate: 'StartDate',
            enddate: 'EndDate',
            policystatus: 'PolicyStatus',
            customername: 'CustomerName',
            identitynumber: 'IdentityNumber',
            insurerid: 'InsurerID',
            insurer_id: 'InsurerID',
            insurercode: 'InsurerCode',
            insurername: 'InsurerName',
            apibaseurl: 'ApiBaseUrl',
            apiversion: 'ApiVersion',
            authtype: 'AuthType',
            contactemail: 'ContactEmail',
            insurerstatus: 'InsurerStatus',
            providerid: 'ProviderID',
            provider_id: 'ProviderID',
            providername: 'ProviderName',
            providertype: 'ProviderType',
            address: 'Address',
            iscashlessnetwork: 'IsCashlessNetwork',
            providerstatus: 'ProviderStatus',
            recordid: 'RecordID',
            record_id: 'RecordID',
            diagnosiscode: 'DiagnosisCode',
            diagnosisdescription: 'DiagnosisDescription',
            admissiondate: 'AdmissionDate',
            dischargedate: 'DischargeDate',
            treatmenttype: 'TreatmentType',
            expenseid: 'ExpenseID',
            expense_id: 'ExpenseID',
            expensetype: 'ExpenseType',
            benefitcode: 'BenefitCode',
            reason: 'Reason',
            documentid: 'DocumentID',
            document_id: 'DocumentID',
            documenttype: 'DocumentType',
            filepath: 'FilePath',
            mimetype: 'MimeType',
            filesize: 'FileSize',
            filehash: 'FileHash',
            source: 'Source',
            uploadedat: 'UploadedAt',
            verificationstatus: 'VerificationStatus',
            historyid: 'HistoryID',
            actortype: 'ActorType',
            actorid: 'ActorID',
            oldstatus: 'OldStatus',
            newstatus: 'NewStatus',
            note: 'Note',
            changedat: 'ChangedAt',
            dateofbirth: 'DateOfBirth',
            consentat: 'ConsentAt',
            consentversion: 'ConsentVersion',
            lastsyncedat: 'LastSyncedAt',
            createdbyname: 'CreatedByName',
            assignedtoname: 'AssignedToName',
            assignedtodepartment: 'AssignedToDepartment',
            provideraddress: 'ProviderAddress',
            providerphone: 'ProviderPhone',
            verifiedby: 'VerifiedBy',
            verifiedbyname: 'VerifiedByName',
            verifiedat: 'VerifiedAt',
            senttoinsurerat: 'SentToInsurerAt',
            inforequestid: 'InfoRequestID',
            request_id: 'InfoRequestID',
            requestcontent: 'RequestContent',
            requestedat: 'RequestedAt',
            duedate: 'DueDate',
            inforequeststatus: 'InfoRequestStatus',
            resolvedat: 'ResolvedAt',
            responseid: 'ResponseID',
            response_id: 'ResponseID',
            submissionid: 'SubmissionID',
            submission_id: 'SubmissionID',
            submissionstatus: 'SubmissionStatus',
            submittedat: 'SubmittedAt',
            attemptno: 'AttemptNo',
            idempotencykey: 'IdempotencyKey',
            nextretryat: 'NextRetryAt',
            callbackreceivedat: 'CallbackReceivedAt',
            errormessage: 'ErrorMessage',
            decision: 'Decision',
            receivedat: 'ReceivedAt',
            rawpayload: 'RawPayload',
            requestpayloadhash: 'RequestPayloadHash',
            logid: 'LogID',
            log_id: 'LogID',
            correlationid: 'CorrelationID',
            correlation_id: 'CorrelationID',
            direction: 'Direction',
            endpoint: 'Endpoint',
            httpmethod: 'HttpMethod',
            httpstatus: 'HttpStatus',
            requestpayload: 'RequestPayload',
            responsepayload: 'ResponsePayload',
            latencyms: 'LatencyMs',
            actorname: 'ActorName',
            historycount: 'HistoryCount',
            history_count: 'HistoryCount',
            submissioncount: 'SubmissionCount',
            submission_count: 'SubmissionCount',
            integrationlogcount: 'IntegrationLogCount',
            integration_log_count: 'IntegrationLogCount',
            lastchangedat: 'LastChangedAt',
            last_changed_at: 'LastChangedAt',
            lastnote: 'LastNote',
            last_note: 'LastNote',
            sessionid: 'SessionID',
            session_id: 'SessionID',
            devicename: 'DeviceName',
            device_name: 'DeviceName',
            osname: 'OSName',
            os_name: 'OSName',
            browsername: 'BrowserName',
            browser_name: 'BrowserName',
            devicetype: 'DeviceType',
            device_type: 'DeviceType',
            useragent: 'UserAgent',
            user_agent: 'UserAgent',
            ipaddress: 'IPAddress',
            ip_address: 'IPAddress',
            status: 'Status',
            securityflag: 'SecurityFlag',
            security_flag: 'SecurityFlag',
            securitynote: 'SecurityNote',
            security_note: 'SecurityNote',
            created_at: 'CreatedAt',
            lastactivityat: 'LastActivityAt',
            last_activity_at: 'LastActivityAt',
            expiresat: 'ExpiresAt',
            expires_at: 'ExpiresAt',
            revokedat: 'RevokedAt',
            revoked_at: 'RevokedAt',
            revokedby: 'RevokedBy',
            revoked_by: 'RevokedBy',
            revokedbyusername: 'RevokedByUsername',
            revoked_by_username: 'RevokedByUsername',
            revokereason: 'RevokeReason',
            revoke_reason: 'RevokeReason',
            iscurrentsession: 'IsCurrentSession',
            is_current_session: 'IsCurrentSession',
            // Ánh xạ dự phòng cho tên cột tiếng Việt từ schema Insurance_VI (init_schema_vi.sql)
            mataikhoan: 'AccountID',
            tendangnhap: 'Username',
            mavaitro: 'RoleID',
            tenvaitro: 'RoleName',
            motavaitro: 'RoleDescription',
            trangthaivaitro: 'RoleStatus',
            quyenhan: 'Permissions',
            quyentuychinh: 'CustomPermissions',
            manv: 'EmployeeID',
            makh: 'customer_id',
            tennv: 'FullName',
            tenkh: 'FullName',
            sodienthoai: 'Phone',
            phongban: 'Department',
            trangthaitaikhoan: 'AccountStatus',
            thoigiantao: 'CreatedAt',
            dangnhapcuoi: 'LastLogin',
            maycbt: 'ClaimID',
            soycbt: 'ClaimNumber',
            loaiycbt: 'ClaimType',
            ngayyeucau: 'ClaimDate',
            ngaysuco: 'IncidentDate',
            sotienyeucau: 'ClaimAmount',
            sotienduyet: 'ApprovedAmount',
            sotientuchoi: 'RejectedAmount',
            sotienhople: 'EligibleAmount',
            trangthaiycbt: 'ClaimStatus',
            mota: 'Description',
            kenhtiepnhan: 'ReceivedChannel',
            nguoitao: 'CreatedBy',
            nguoixuly: 'AssignedTo',
            mathamchieunbh: 'InsurerClaimRef',
            mahdbh: 'PolicyID',
            sohopdong: 'PolicyNumber',
            sohopdongnbh: 'InsurerPolicyNumber',
            ngaybatdau: 'StartDate',
            ngayketthuc: 'EndDate',
            trangthaihdbh: 'PolicyStatus',
            socccd: 'IdentityNumber',
            manbh: 'InsurerID',
            kyhieunbh: 'InsurerCode',
            tennbh: 'InsurerName',
            duongdanapi: 'ApiBaseUrl',
            phienbanapi: 'ApiVersion',
            loaixacthuc: 'AuthType',
            emaillienhe: 'ContactEmail',
            trangthainbh: 'InsurerStatus',
            macsyt: 'ProviderID',
            tencsyt: 'ProviderName',
            loaicsyt: 'ProviderType',
            diachi: 'Address',
            thuocmangluoibaolanh: 'IsCashlessNetwork',
            trangthaicsyt: 'ProviderStatus',
            mahsyt: 'RecordID',
            machandoan: 'DiagnosisCode',
            motachandoan: 'DiagnosisDescription',
            ngaynhapvien: 'AdmissionDate',
            ngayxuatvien: 'DischargeDate',
            loaidieutri: 'TreatmentType',
            machiphi: 'ExpenseID',
            loaichiphi: 'ExpenseType',
            maquyenloi: 'BenefitCode',
            lydo: 'Reason',
            machungtu: 'DocumentID',
            loaichungtu: 'DocumentType',
            duongdantep: 'FilePath',
            dinhdangtep: 'MimeType',
            kichthuoctep: 'FileSize',
            mabamtep: 'FileHash',
            nguontailen: 'Source',
            thoigiantailen: 'UploadedAt',
            trangthaixacminh: 'VerificationStatus',
            malichsu: 'HistoryID',
            loaitacnhan: 'ActorType',
            matacnhan: 'ActorID',
            trangthaicu: 'OldStatus',
            trangthaimoi: 'NewStatus',
            ghichu: 'Note',
            thoigianthaydoi: 'ChangedAt',
            ngaysinh: 'DateOfBirth',
            thoigiandongy: 'ConsentAt',
            phienbandongy: 'ConsentVersion',
            thoigiandongbocuoi: 'LastSyncedAt',
            maphien: 'SessionID',
            tenthietbi: 'DeviceName',
            tenhedieuhanh: 'OSName',
            tentrinhduyet: 'BrowserName',
            loaithietbi: 'DeviceType',
            thongtintrinhduyet: 'UserAgent',
            diachiip: 'IPAddress',
            trangthai: 'Status',
            cobaomat: 'SecurityFlag',
            ghichubaomat: 'SecurityNote',
            hoatdongcuoi: 'LastActivityAt',
            thoigianhethan: 'ExpiresAt',
            thoigianthuhoi: 'RevokedAt',
            nguoithuhoi: 'RevokedBy',
            lydothuhoi: 'RevokeReason'
        };

        const out = { ...row };
        for (const [k, v] of Object.entries(row)) {
            const mapped = map[k.toLowerCase()];
            if (mapped && out[mapped] === undefined) {
                out[mapped] = v;
            }
        }
        return out;
    }

    /**
     * Chuẩn hóa cấu trúc chi tiết hồ sơ bồi thường
     * @param {Object} rawData Dữ liệu chi tiết từ API
     * @returns {Object}
     */
    function normalizeClaimDetails(rawData) {
        if (!rawData) return null;
        const claim = normalizeRecord(rawData.claim || rawData);
        const policy = normalizeRecord(rawData.policy || {});
        const customer = normalizeRecord(rawData.customer || {});
        const insurer = normalizeRecord(rawData.insurer || {});
        const medicalRecord = rawData.medicalRecord ? normalizeRecord(rawData.medicalRecord) : null;
        const expenses = Array.isArray(rawData.expenses) ? rawData.expenses.map(normalizeRecord) : [];
        const documents = Array.isArray(rawData.documents) ? rawData.documents.map(normalizeRecord) : [];
        const history = Array.isArray(rawData.history) ? rawData.history.map(normalizeRecord) : [];
        const infoRequests = Array.isArray(rawData.infoRequests) ? rawData.infoRequests.map(normalizeRecord) : [];
        const insurerResponses = Array.isArray(rawData.insurerResponses) ? rawData.insurerResponses.map(normalizeRecord) : [];
        const claimSubmissions = Array.isArray(rawData.claimSubmissions) ? rawData.claimSubmissions.map(normalizeRecord) : [];

        return {
            ...rawData,
            claim,
            policy,
            customer,
            insurer,
            medicalRecord,
            expenses,
            documents,
            history,
            infoRequests,
            insurerResponses,
            claimSubmissions
        };
    }

    // ============================================================================
    // ĐỐI TƯỢNG PORTAL API CHÍNH (CHỈ DÙNG POSTGRESQL QUA REST API)
    // ============================================================================
    const PortalAPI = {
        /**
         * Lấy thông tin người dùng đang đăng nhập từ LocalStorage
         * @returns {Object|null}
         */
        getCurrentUser() {
            try {
                const stored = safeGetStorage(STORAGE_KEYS.USER, null);
                return stored ? normalizeRecord(stored) : null;
            } catch (error) {
                console.error('[PortalAPI] Lỗi khi lấy thông tin người dùng hiện tại:', error.message);
                return null;
            }
        },

        /**
         * Lưu thông tin người dùng và token vào LocalStorage
         * @param {Object} user Thông tin tài khoản
         * @param {string} [token] Chuỗi token xác thực
         */
        setSession(user, token) {
            try {
                if (user) {
                    safeSetStorage(STORAGE_KEYS.USER, normalizeRecord(user));
                }
                if (token) {
                    safeSetStorage(STORAGE_KEYS.TOKEN, token);
                }
            } catch (error) {
                console.error('[PortalAPI] Lỗi khi lưu phiên đăng nhập:', error.message);
            }
        },

        /**
         * Kiểm tra xem người dùng đã đăng nhập có phiên hợp lệ trong LocalStorage hay chưa
         * @returns {boolean}
         */
        hasSession() {
            try {
                const token = safeGetStorage(STORAGE_KEYS.TOKEN, '');
                const user = safeGetStorage(STORAGE_KEYS.USER, null);
                return Boolean(token && user);
            } catch (error) {
                console.error('[PortalAPI] Lỗi kiểm tra phiên đăng nhập:', error.message);
                return false;
            }
        },

        /**
         * Đăng xuất khỏi hệ thống: thông báo Backend đánh dấu LOGGED_OUT và xóa phiên lưu trữ
         */
        async logout() {
            try {
                const token = safeGetStorage(STORAGE_KEYS.TOKEN, '');
                if (token) {
                    try {
                        await fetch('/api/auth/logout', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${token}`
                            }
                        });
                    } catch (netErr) {
                        console.warn('[PortalAPI] Không thể gửi yêu cầu đăng xuất lên máy chủ:', netErr.message);
                    }
                }
            } catch (error) {
                console.error('[PortalAPI] Lỗi khi đăng xuất:', error.message);
            } finally {
                this.clearSession();
            }
        },

        /**
         * Xóa phiên đăng nhập hiện tại khỏi LocalStorage
         */
        clearSession() {
            try {
                safeRemoveStorage(STORAGE_KEYS.TOKEN);
                safeRemoveStorage(STORAGE_KEYS.USER);
            } catch (error) {
                console.error('[PortalAPI] Lỗi khi xóa phiên đăng nhập:', error.message);
            }
        },

        /**
         * Lấy danh sách header mặc định (kèm Bearer Token & x-account-id)
         * @param {boolean} [isFormData=false] Có phải FormData tải tệp lên hay không
         * @returns {Object}
         */
        getHeaders(isFormData = false) {
            try {
                const headers = {};
                if (!isFormData) {
                    headers['Content-Type'] = 'application/json';
                }
                const token = safeGetStorage(STORAGE_KEYS.TOKEN, '');
                const currentUser = this.getCurrentUser();

                if (token) {
                    headers['Authorization'] = `Bearer ${token}`;
                }
                if (currentUser && currentUser.AccountID) {
                    headers['x-account-id'] = currentUser.AccountID;
                }
                return headers;
            } catch (error) {
                console.warn('[PortalAPI] Lỗi khi tạo HTTP Headers:', error.message);
                return isFormData ? {} : { 'Content-Type': 'application/json' };
            }
        },

        /**
         * Hàm bọc fetch tổng quát có try-catch và chuẩn hóa lỗi HTTP
         * @param {string} url Đường dẫn API
         * @param {Object} [options={}] Tùy chọn fetch
         * @returns {Promise<Object>}
         */
        async request(url, options = {}) {
            try {
                const isFormData = options.body instanceof FormData;
                const fetchOptions = {
                    ...options,
                    headers: {
                        ...this.getHeaders(isFormData),
                        ...(options.headers || {})
                    }
                };

                const response = await fetch(url, fetchOptions);
                const contentType = response.headers.get('content-type') || '';
                let payload = null;

                if (contentType.includes('application/json')) {
                    payload = await response.json();
                } else {
                    const text = await response.text();
                    payload = { message: text };
                }

                if (!response.ok) {
                    const errCode = payload && payload.error && payload.error.code ? payload.error.code : null;
                    const errMsg =
                        (payload && payload.error && payload.error.message) ||
                        (payload && payload.message) ||
                        `Lỗi HTTP ${response.status}`;

                    // Nếu máy chủ báo phiên đã bị thu hồi hoặc hết hạn, xóa phiên local và thông báo giao diện
                    if (
                        response.status === 401 &&
                        (errCode === 'SESSION_REVOKED' || errCode === 'SESSION_EXPIRED' || errCode === 'AUTH_REQUIRED') &&
                        !String(url).includes('/api/auth/login')
                    ) {
                        this.clearSession();
                        try {
                            window.dispatchEvent(
                                new CustomEvent('portal:session-invalidated', {
                                    detail: { code: errCode, message: errMsg }
                                })
                            );
                        } catch (evtErr) {
                            console.warn('[PortalAPI] Không thể phát sự kiện session-invalidated:', evtErr.message);
                        }
                    }

                    const err = new Error(errMsg);
                    err.statusCode = response.status;
                    err.code = errCode;
                    err.payload = payload;
                    throw err;
                }

                return payload;
            } catch (error) {
                console.error(`[PortalAPI] Lỗi gọi API (${url}):`, error.message);
                throw error;
            }
        },

        /**
         * Kiểm tra sức khỏe Server và kết nối PostgreSQL (/health)
         * @returns {Promise<Object>}
         */
        async checkHealth() {
            try {
                return await this.request('/health', { method: 'GET' });
            } catch (error) {
                return {
                    status: 'DOWN',
                    database: { type: 'PostgreSQL', connected: false },
                    error: error.message
                };
            }
        },

        // ====================================================================
        // NHÓM API XÁC THỰC & TÀI KHOẢN (/api/auth/*)
        // ====================================================================

        /**
         * Đăng nhập vào hệ thống (/api/auth/login)
         * @param {string} username Tên đăng nhập
         * @param {string} password Mật khẩu
         * @returns {Promise<Object>}
         */
        async login(username, password) {
            try {
                const res = await this.request('/api/auth/login', {
                    method: 'POST',
                    body: JSON.stringify({ username, password })
                });

                const account = normalizeRecord(res.account || res.user || (res.data && res.data.account));
                const token = res.token || (res.data && res.data.token);
                this.setSession(account, token);

                return {
                    success: true,
                    token,
                    account,
                    user: account
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy thông tin người dùng hiện tại (/api/auth/me)
         * @returns {Promise<Object>}
         */
        async getMe() {
            try {
                const res = await this.request('/api/auth/me', { method: 'GET' });
                const user = normalizeRecord(res.account || res.user || res.data);
                if (user) this.setSession(user);
                return { success: true, data: user };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy danh sách tài khoản trong bảng Account (/api/auth/accounts)
         * @param {Object} [filters={}] Bộ lọc ({ roleId, status, keyword })
         * @returns {Promise<Object>}
         */
        async getAccounts(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.roleId) params.set('roleId', filters.roleId);
                if (filters.status) params.set('status', filters.status);
                if (filters.keyword) params.set('keyword', filters.keyword);
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/auth/accounts${qs}`, { method: 'GET' });
                const rawList = res.accounts || res.data || [];
                const list = rawList.map(normalizeRecord);

                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy danh sách nhân viên nội bộ (/api/auth/employees)
         * @returns {Promise<Object>}
         */
        async getEmployees() {
            try {
                const res = await this.request('/api/auth/employees', { method: 'GET' });
                const rawList = res.employees || res.data || [];
                const list = rawList.map(normalizeRecord);
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tạo tài khoản mới (/api/auth/accounts)
         * @param {Object} payload Dữ liệu tài khoản mới
         * @returns {Promise<Object>}
         */
        async createAccount(payload) {
            try {
                const res = await this.request('/api/auth/accounts', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });
                const created = normalizeRecord(res.account || res.data);
                return {
                    success: true,
                    message: res.message || 'Tạo tài khoản mới thành công.',
                    data: created
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Cập nhật trạng thái tài khoản (/api/auth/accounts/:id/status)
         * @param {string} accountId Mã tài khoản
         * @param {string} status Trạng thái mới (ACTIVE, LOCKED, INACTIVE)
         * @returns {Promise<Object>}
         */
        async updateAccountStatus(accountId, status) {
            try {
                const res = await this.request(`/api/auth/accounts/${encodeURIComponent(accountId)}/status`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status, accountStatus: status })
                });
                const updated = normalizeRecord(res.account || res.data);
                return {
                    success: true,
                    message: res.message || `Đã cập nhật trạng thái tài khoản sang ${status}.`,
                    data: updated
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy thông tin chi tiết một tài khoản kèm hồ sơ nhân viên (/api/auth/accounts/:id)
         * @param {string} accountId Mã tài khoản hoặc Username
         * @returns {Promise<Object>}
         */
        async getAccountById(accountId) {
            try {
                const res = await this.request(`/api/auth/accounts/${encodeURIComponent(accountId)}`, {
                    method: 'GET'
                });
                const account = normalizeRecord(res.account || res.data);
                return {
                    success: true,
                    data: account
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Thay đổi mật khẩu tài khoản (/api/auth/accounts/:id/password)
         * @param {string} accountId Mã tài khoản hoặc Username
         * @param {string} newPassword Mật khẩu mới
         * @returns {Promise<Object>}
         */
        async changeAccountPassword(accountId, newPassword) {
            try {
                const res = await this.request(`/api/auth/accounts/${encodeURIComponent(accountId)}/password`, {
                    method: 'PATCH',
                    body: JSON.stringify({ newPassword, password: newPassword })
                });
                return {
                    success: true,
                    message: res.message || 'Đã cập nhật mật khẩu thành công.',
                    data: res.data || null
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy danh sách vai trò (/api/auth/roles)
         * @returns {Promise<Object>}
         */
        async getRoles() {
            try {
                const res = await this.request('/api/auth/roles', { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data : (res.roles || []);
                return {
                    success: true,
                    data: list.map(normalizeRecord)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy định nghĩa 5 phân hệ và Ma trận phân quyền hiện hành từ PostgreSQL (/api/auth/permissions/matrix)
         * @returns {Promise<Object>}
         */
        async getPermissionsMatrix() {
            try {
                const res = await this.request('/api/auth/permissions/matrix', { method: 'GET' });
                const raw = res.data || res;
                return {
                    success: true,
                    data: {
                        modules: Array.isArray(raw.modules) ? raw.modules : [],
                        roles: Array.isArray(raw.roles) ? raw.roles.map(normalizeRecord) : [],
                        defaultRolePermissions: raw.defaultRolePermissions || {}
                    }
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lưu Ma trận phân quyền theo Vai trò vào PostgreSQL (/api/auth/permissions/matrix)
         * @param {Object|Array} rolesPayload Bản đồ { [roleId]: { MODULE: LEVEL } } hoặc mảng vai trò
         * @returns {Promise<Object>}
         */
        async updatePermissionsMatrix(rolesPayload) {
            try {
                const res = await this.request('/api/auth/permissions/matrix', {
                    method: 'PUT',
                    body: JSON.stringify({ roles: rolesPayload })
                });
                const raw = res.data || res;
                return {
                    success: true,
                    message: res.message || 'Đã lưu Ma trận phân quyền nội bộ thành công.',
                    data: {
                        modules: Array.isArray(raw.modules) ? raw.modules : [],
                        roles: Array.isArray(raw.roles) ? raw.roles.map(normalizeRecord) : [],
                        defaultRolePermissions: raw.defaultRolePermissions || {}
                    }
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Cập nhật Vai trò và Quyền ghi đè riêng của một tài khoản (/api/auth/accounts/:id/permissions)
         * @param {string} accountId Mã tài khoản hoặc Username
         * @param {Object} payload ({ roleId, customPermissions, resetCustomPermissions, syncEmployeeRole })
         * @returns {Promise<Object>}
         */
        async updateAccountPermissions(accountId, payload) {
            try {
                const res = await this.request(`/api/auth/accounts/${encodeURIComponent(accountId)}/permissions`, {
                    method: 'PATCH',
                    body: JSON.stringify(payload || {})
                });
                const updated = normalizeRecord(res.account || res.data);
                return {
                    success: true,
                    message: res.message || 'Đã cập nhật vai trò và phân quyền tài khoản thành công.',
                    data: updated
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy danh sách thiết bị & phiên đăng nhập thực tế từ PostgreSQL (/api/auth/sessions)
         * @param {Object} [filters={}] ({ status, keyword, onlyAlerts })
         * @returns {Promise<Object>}
         */
        async getDeviceSessions(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.status) params.set('status', filters.status);
                if (filters.keyword) params.set('keyword', filters.keyword);
                if (filters.onlyAlerts) params.set('onlyAlerts', 'true');
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/auth/sessions${qs}`, { method: 'GET' });
                const raw = res.data || res;
                const rawSessions = Array.isArray(raw.sessions)
                    ? raw.sessions
                    : Array.isArray(res.sessions)
                      ? res.sessions
                      : [];

                return {
                    success: true,
                    summary: raw.summary || res.summary || {
                        activeDevicesCount: 0,
                        loginsLast24hCount: 0,
                        securityAlertsCount: 0,
                        revokedLast24hCount: 0
                    },
                    currentSessionId: raw.currentSessionId || res.currentSessionId || null,
                    data: rawSessions.map(normalizeRecord)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Thu hồi một phiên thiết bị cụ thể (/api/auth/sessions/:sessionId/revoke)
         * @param {string} sessionId Mã phiên cần thu hồi
         * @param {string} [reason] Lý do thu hồi
         * @returns {Promise<Object>}
         */
        async revokeDeviceSession(sessionId, reason = '') {
            try {
                const res = await this.request(`/api/auth/sessions/${encodeURIComponent(sessionId)}/revoke`, {
                    method: 'POST',
                    body: JSON.stringify({ reason })
                });
                return {
                    success: true,
                    message: res.message || 'Đã thu hồi phiên thiết bị thành công.',
                    data: normalizeRecord(res.session || res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Thu hồi toàn bộ các phiên thiết bị đang hoạt động khác (/api/auth/sessions/revoke-others)
         * @param {string} [reason] Lý do thu hồi
         * @returns {Promise<Object>}
         */
        async revokeOtherDeviceSessions(reason = '') {
            try {
                const res = await this.request('/api/auth/sessions/revoke-others', {
                    method: 'POST',
                    body: JSON.stringify({ reason })
                });
                return {
                    success: true,
                    message: res.message || 'Đã thu hồi toàn bộ phiên thiết bị khác.',
                    revokedCount: Number(res.revokedCount ?? res.data?.revokedCount ?? 0)
                };
            } catch (error) {
                throw error;
            }
        },

        // ====================================================================
        // NHÓM API NGHIỆP VỤ PORTAL & HỒ SƠ (/api/portal/* & /api/claims/*)
        // ====================================================================

        /**
         * Lấy dữ liệu thống kê Dashboard (/api/portal/dashboard)
         * @param {Object} [filters={}] Bộ lọc thời gian ({ range, year })
         * @returns {Promise<Object>}
         */
        async getDashboard(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters?.range) params.set('range', String(filters.range));
                if (filters?.year) params.set('year', String(filters.year));
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/portal/dashboard${qs}`, { method: 'GET' });
                const raw = res.data || res;
                const statusCounts = raw.statusCounts || raw.byStatus || {};

                const byStatus = {
                    Received: Number(statusCounts.Received ?? raw.receivedCount ?? 0),
                    PendingVerification: Number(statusCounts.PendingVerification ?? raw.pendingVerificationCount ?? 0),
                    PreValidationOk: Number(statusCounts.PreValidationOk ?? raw.preValidationOkCount ?? 0),
                    NeedMoreInfo: Number(statusCounts.NeedMoreInfo ?? raw.needMoreInfoCount ?? 0),
                    SubmittedToInsurer: Number(statusCounts.SubmittedToInsurer ?? raw.submittedToInsurerCount ?? 0),
                    FailedSubmission: Number(statusCounts.FailedSubmission ?? raw.failedSubmissionCount ?? 0),
                    Approved: Number(statusCounts.Approved ?? raw.fullApprovedCount ?? 0),
                    PartiallyApproved: Number(statusCounts.PartiallyApproved ?? raw.partiallyApprovedCount ?? 0),
                    Rejected: Number(statusCounts.Rejected ?? raw.rejectedCount ?? 0)
                };

                const internalProcessingCount = Number(
                    raw.internalProcessingCount ??
                        (byStatus.Received + byStatus.PendingVerification + byStatus.PreValidationOk)
                );
                const inProgressCount = Number(
                    raw.inProgressCount ??
                        (internalProcessingCount + byStatus.SubmittedToInsurer + byStatus.FailedSubmission)
                );
                const approvedCount = Number(
                    raw.approvedCount ?? (byStatus.Approved + byStatus.PartiallyApproved)
                );

                return {
                    success: true,
                    data: {
                        totalClaims: Number(raw.totalClaims ?? 0),
                        totalRequestedAmount: Number(raw.totalRequestedAmount ?? raw.totalClaimAmount ?? 0),
                        totalApprovedAmount: Number(raw.totalApprovedAmount ?? 0),
                        summary: {
                            totalClaims: Number(raw.totalClaims ?? 0),
                            totalRequestedAmount: Number(raw.totalRequestedAmount ?? raw.totalClaimAmount ?? 0),
                            totalApprovedAmount: Number(raw.totalApprovedAmount ?? 0),
                            inProgressCount,
                            internalProcessingCount,
                            submittedToInsurerCount: byStatus.SubmittedToInsurer,
                            failedSubmissionCount: byStatus.FailedSubmission,
                            preValidationOkCount: byStatus.PreValidationOk,
                            needMoreInfoCount: byStatus.NeedMoreInfo,
                            approvedCount,
                            fullApprovedCount: byStatus.Approved,
                            partiallyApprovedCount: byStatus.PartiallyApproved,
                            rejectedCount: byStatus.Rejected
                        },
                        byStatus,
                        byInsurer: Array.isArray(raw.byInsurer || raw.insurerStats)
                            ? (raw.byInsurer || raw.insurerStats)
                            : [],
                        monthlyStats: Array.isArray(raw.monthlyStats) ? raw.monthlyStats : [],
                        byClaimType: Array.isArray(raw.byClaimType) ? raw.byClaimType : [],
                        availableYears: Array.isArray(raw.availableYears) ? raw.availableYears : [],
                        appliedFilter: raw.appliedFilter || { range: 'all', year: null },
                        recentClaims: Array.isArray(raw.recentClaims)
                            ? raw.recentClaims.map(normalizeRecord)
                            : []
                    }
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tạo mới hồ sơ bồi thường (/api/portal/claims) kèm một hoặc nhiều tệp chứng từ
         * @param {Object} payload Dữ liệu biểu mẫu nộp hồ sơ mới
         * @param {Array<{ file: File, documentType?: string }>|File} documentsOrFile Danh sách chứng từ hoặc 1 tệp đơn
         * @param {string} [documentType='FINANCIAL_INVOICE'] Loại chứng từ dự phòng
         * @returns {Promise<Object>}
         */
        async createClaim(payload, documentsOrFile, documentType = 'FINANCIAL_INVOICE') {
            try {
                const formData = new FormData();
                formData.append('payload', JSON.stringify(payload || {}));

                if (Array.isArray(documentsOrFile)) {
                    const docTypes = [];
                    documentsOrFile.forEach((entry) => {
                        if (entry && entry.file) {
                            formData.append('files', entry.file);
                            docTypes.push(entry.documentType || documentType || 'FINANCIAL_INVOICE');
                        }
                    });
                    formData.append('documentTypes', JSON.stringify(docTypes));
                    formData.append('documentType', docTypes[0] || documentType || 'FINANCIAL_INVOICE');
                } else if (documentsOrFile) {
                    formData.append('files', documentsOrFile);
                    formData.append('documentTypes', JSON.stringify([documentType || 'FINANCIAL_INVOICE']));
                    formData.append('documentType', documentType || 'FINANCIAL_INVOICE');
                }

                formData.append('source', 'customer');

                const res = await this.request('/api/portal/claims', {
                    method: 'POST',
                    body: formData
                });
                return {
                    success: true,
                    message: res.message || 'Nộp hồ sơ bồi thường mới thành công.',
                    data: normalizeRecord(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Chỉnh sửa thông tin hồ sơ bồi thường, y tế và bảng kê chi phí (PUT /api/portal/claims/:id)
         * @param {string} claimId Mã hồ sơ
         * @param {Object} payload Dữ liệu cập nhật
         * @returns {Promise<Object>}
         */
        async updateClaim(claimId, payload) {
            try {
                const currentUser = this.getCurrentUser();
                const res = await this.request(`/api/portal/claims/${encodeURIComponent(claimId)}`, {
                    method: 'PUT',
                    body: JSON.stringify({
                        ...payload,
                        actorId: payload.actorId || (currentUser ? currentUser.EmployeeID || currentUser.AccountID : null)
                    })
                });
                return {
                    success: true,
                    message: res.message || 'Đã cập nhật hồ sơ bồi thường thành công.',
                    data: normalizeClaimDetails(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tải tệp nhị phân (Excel/CSV/Template) có kèm Bearer Token và tự động lưu trên trình duyệt
         * @param {string} url Đường dẫn API xuất file
         * @param {string} fallbackFilename Tên tệp dự phòng
         * @returns {Promise<{ fileName: string }>}
         */
        async downloadFile(url, fallbackFilename = 'export.xlsx') {
            try {
                const response = await fetch(url, {
                    method: 'GET',
                    headers: this.getHeaders(true)
                });

                if (!response.ok) {
                    let errMsg = `Không thể tải tệp (HTTP ${response.status})`;
                    try {
                        const errJson = await response.json();
                        errMsg =
                            (errJson && errJson.error && errJson.error.message) ||
                            (errJson && errJson.message) ||
                            errMsg;
                    } catch {
                        // Giữ nguyên thông báo lỗi mặc định
                    }
                    const err = new Error(errMsg);
                    err.statusCode = response.status;
                    throw err;
                }

                const blob = await response.blob();
                const rawHeaderName = response.headers.get('x-export-filename') || '';
                const fileName = rawHeaderName ? decodeURIComponent(rawHeaderName) : fallbackFilename;

                const objectUrl = window.URL.createObjectURL(blob);
                try {
                    const a = document.createElement('a');
                    a.href = objectUrl;
                    a.download = fileName;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                } finally {
                    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1500);
                }

                return { fileName };
            } catch (error) {
                console.error(`[PortalAPI] Lỗi khi tải tệp (${url}):`, error.message);
                throw error;
            }
        },

        /**
         * Xuất danh sách hồ sơ bồi thường ra Excel (.xlsx) hoặc CSV (.csv)
         * @param {Object} [filters={}] ({ status, keyword })
         * @param {string} [format='xlsx']
         */
        async exportClaims(filters = {}, format = 'xlsx') {
            try {
                const params = new URLSearchParams();
                if (filters.status) params.set('status', filters.status);
                if (filters.keyword) params.set('keyword', filters.keyword);
                params.set('format', format === 'csv' ? 'csv' : 'xlsx');
                return await this.downloadFile(
                    `/api/portal/claims/export?${params.toString()}`,
                    `danh-sach-ho-so.${format === 'csv' ? 'csv' : 'xlsx'}`
                );
            } catch (error) {
                throw error;
            }
        },

        /**
         * Gửi hồ sơ sang Doanh nghiệp Bảo hiểm (/api/portal/claims/:id/submit-insurer)
         * @param {string} claimId Mã hồ sơ
         * @returns {Promise<Object>}
         */
        async submitToInsurer(claimId, options = {}) {
            try {
                const currentUser = this.getCurrentUser();
                const res = await this.request(`/api/portal/claims/${encodeURIComponent(claimId)}/submit-insurer`, {
                    method: 'POST',
                    body: JSON.stringify({
                        ...options,
                        actorId: options.actorId || (currentUser ? currentUser.EmployeeID || currentUser.AccountID : null)
                    })
                });
                return {
                    success: true,
                    message: res.message || 'Đã chuyển hồ sơ sang Doanh nghiệp bảo hiểm.',
                    data: res.data || res
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy dữ liệu kết quả thẩm định từ DNBH trả về (GET /api/portal/claims/:id/insurer-inbound)
         * @param {string} claimId Mã hồ sơ
         * @returns {Promise<Object>}
         */
        async getInsurerInboundFeedback(claimId) {
            try {
                const res = await this.request(`/api/portal/claims/${encodeURIComponent(claimId)}/insurer-inbound`, {
                    method: 'GET'
                });
                return {
                    success: true,
                    data: res.data || res
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Ghi nhận phản hồi thẩm định từ DNBH (/api/portal/claims/:id/insurer-decision)
         * @param {string} claimId Mã hồ sơ
         * @param {Object} payload ({ decision, approvedAmount, note })
         * @returns {Promise<Object>}
         */
        async recordInsurerDecision(claimId, payload) {
            try {
                const currentUser = this.getCurrentUser();
                const res = await this.request(`/api/portal/claims/${encodeURIComponent(claimId)}/insurer-decision`, {
                    method: 'POST',
                    body: JSON.stringify({
                        ...payload,
                        actorId: currentUser ? currentUser.EmployeeID || currentUser.AccountID : null
                    })
                });
                return {
                    success: true,
                    message: res.message || 'Đã ghi nhận phán quyết từ DNBH.',
                    data: res.data || res
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tìm kiếm và liệt kê danh sách hồ sơ bồi thường (/api/portal/claims)
         * @param {Object} [filters={}] Bộ lọc ({ status, keyword, assignedTo })
         * @returns {Promise<Object>}
         */
        async getClaims(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.status) params.set('status', filters.status);
                if (filters.keyword) params.set('keyword', filters.keyword);
                if (filters.assignedTo) params.set('assignedTo', filters.assignedTo);
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/portal/claims${qs}`, { method: 'GET' });
                const rows = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return {
                    success: true,
                    total: rows.length,
                    data: rows
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy chi tiết đầy đủ một hồ sơ bồi thường (/api/portal/claims/:id)
         * @param {string} claimId Mã hồ sơ
         * @returns {Promise<Object>}
         */
        async getClaimById(claimId) {
            try {
                const res = await this.request(`/api/portal/claims/${encodeURIComponent(claimId)}`, {
                    method: 'GET'
                });
                return {
                    success: true,
                    data: normalizeClaimDetails(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy danh sách hồ sơ bồi thường kèm thông tin tổng hợp lịch sử và số lượng log (/api/portal/claim-history)
         * @param {Object} [filters={}] Bộ lọc ({ status, keyword })
         * @returns {Promise<Object>}
         */
        async getClaimHistoryList(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.status) params.set('status', filters.status);
                if (filters.keyword) params.set('keyword', filters.keyword);
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/portal/claim-history${qs}`, { method: 'GET' });
                const rows = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return {
                    success: true,
                    total: rows.length,
                    data: rows
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy chi tiết lịch sử xử lý, lượt gửi DNBH, phản hồi thẩm định và log kỹ thuật API (/api/portal/claim-history/:id)
         * @param {string} claimId Mã hồ sơ bồi thường
         * @returns {Promise<Object>}
         */
        async getClaimHistoryDetail(claimId) {
            try {
                const res = await this.request(`/api/portal/claim-history/${encodeURIComponent(claimId)}`, {
                    method: 'GET'
                });
                const raw = res.data || {};
                return {
                    success: true,
                    data: {
                        claim: normalizeRecord(raw.claim || {}),
                        summary: raw.summary || {},
                        history: Array.isArray(raw.history) ? raw.history.map(normalizeRecord) : [],
                        claimSubmissions: Array.isArray(raw.claimSubmissions) ? raw.claimSubmissions.map(normalizeRecord) : [],
                        insurerResponses: Array.isArray(raw.insurerResponses) ? raw.insurerResponses.map(normalizeRecord) : [],
                        infoRequests: Array.isArray(raw.infoRequests) ? raw.infoRequests.map(normalizeRecord) : [],
                        integrationLogs: Array.isArray(raw.integrationLogs) ? raw.integrationLogs.map(normalizeRecord) : [],
                        documentEvents: Array.isArray(raw.documentEvents) ? raw.documentEvents.map(normalizeRecord) : []
                    }
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Kích hoạt Pre-validation Engine cho hồ sơ (/api/portal/claims/:id/validate)
         * @param {string} claimId Mã hồ sơ
         * @returns {Promise<Object>}
         */
        async validateClaim(claimId) {
            try {
                const currentUser = this.getCurrentUser();
                const employeeId = currentUser ? currentUser.EmployeeID || currentUser.AccountID || null : null;
                const res = await this.request(`/api/portal/claims/${encodeURIComponent(claimId)}/validate`, {
                    method: 'POST',
                    body: JSON.stringify({ employeeId, actorId: employeeId })
                });
                return {
                    success: true,
                    message: res.message || 'Đã hoàn tất tiền kiểm tra hồ sơ.',
                    data: res.data || res
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tải lên chứng từ đính kèm cho hồ sơ (/api/claims/:id/documents)
         * @param {string} claimId Mã hồ sơ
         * @param {FormData} formData Dữ liệu tệp đính kèm (file, documentType, source)
         * @returns {Promise<Object>}
         */
        async uploadDocument(claimId, formData) {
            try {
                const res = await this.request(`/api/claims/${encodeURIComponent(claimId)}/documents`, {
                    method: 'POST',
                    body: formData
                });
                return {
                    success: true,
                    message: res.message || 'Tải lên chứng từ thành công.',
                    data: normalizeRecord(res.data),
                    warning: res.warning || null
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Xác thực / Từ chối / Đặt lại trạng thái một chứng từ đính kèm (PATCH /api/claims/:id/documents/:documentId/verify)
         * @param {string} claimId Mã hồ sơ bồi thường
         * @param {string} documentId Mã chứng từ
         * @param {Object} [payload={}] ({ status: 'VERIFIED'|'REJECTED'|'PENDING', note })
         * @returns {Promise<Object>}
         */
        async verifyClaimDocument(claimId, documentId, payload = {}) {
            try {
                const currentUser = this.getCurrentUser();
                const employeeId = currentUser ? currentUser.EmployeeID || currentUser.AccountID || null : null;
                const res = await this.request(
                    `/api/claims/${encodeURIComponent(claimId)}/documents/${encodeURIComponent(documentId)}/verify`,
                    {
                        method: 'PATCH',
                        body: JSON.stringify({
                            ...payload,
                            employeeId: payload.employeeId || employeeId,
                            actorId: payload.actorId || employeeId
                        })
                    }
                );
                return {
                    success: true,
                    message: res.message || 'Đã cập nhật trạng thái xác thực chứng từ.',
                    data: normalizeRecord(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Xác thực đồng loạt tất cả chứng từ đang chờ xác minh của hồ sơ (POST /api/claims/:id/documents/verify-all)
         * @param {string} claimId Mã hồ sơ bồi thường
         * @returns {Promise<Object>}
         */
        async verifyAllClaimDocuments(claimId) {
            try {
                const currentUser = this.getCurrentUser();
                const employeeId = currentUser ? currentUser.EmployeeID || currentUser.AccountID || null : null;
                const res = await this.request(
                    `/api/claims/${encodeURIComponent(claimId)}/documents/verify-all`,
                    {
                        method: 'POST',
                        body: JSON.stringify({ employeeId, actorId: employeeId })
                    }
                );
                return {
                    success: true,
                    message: res.message || 'Đã xác thực toàn bộ chứng từ đang chờ xác minh.',
                    data: res.data || {}
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Bí danh tương thích ngược cho hàm uploadDocument khi tải chứng từ bồi thường
         * @param {string} claimId Mã hồ sơ
         * @param {FormData} formData Dữ liệu tệp đính kèm
         * @returns {Promise<Object>}
         */
        async uploadClaimDocument(claimId, formData) {
            return this.uploadDocument(claimId, formData);
        },

        /**
         * Tải nội dung nhị phân (Blob) của chứng từ đính kèm để xem trước hoặc tải xuống an toàn
         * @param {string} claimId Mã hồ sơ bồi thường
         * @param {string} documentId Mã chứng từ
         * @param {Object} [options={}] Tùy chọn ({ download: boolean })
         * @returns {Promise<{ blob: Blob, contentType: string, fileName: string, isSample: boolean }>}
         */
        async fetchClaimDocumentBlob(claimId, documentId, options = {}) {
            try {
                const qs = options.download ? '?download=1' : '';
                const url = `/api/claims/${encodeURIComponent(claimId)}/documents/${encodeURIComponent(documentId)}/content${qs}`;
                const response = await fetch(url, {
                    method: 'GET',
                    headers: this.getHeaders(true)
                });

                if (!response.ok) {
                    let errMsg = `Không thể tải chứng từ (HTTP ${response.status})`;
                    try {
                        const errJson = await response.json();
                        errMsg =
                            (errJson && errJson.error && errJson.error.message) ||
                            (errJson && errJson.message) ||
                            errMsg;
                    } catch {
                        // Giữ nguyên thông báo lỗi HTTP mặc định
                    }
                    const err = new Error(errMsg);
                    err.statusCode = response.status;
                    throw err;
                }

                const blob = await response.blob();
                const contentType = response.headers.get('content-type') || blob.type || 'application/octet-stream';
                const rawHeaderName = response.headers.get('x-document-filename') || '';
                const fileName = rawHeaderName ? decodeURIComponent(rawHeaderName) : `${documentId}`;
                const isSample = String(response.headers.get('x-document-sample') || '').toLowerCase() === 'true';

                return { blob, contentType, fileName, isSample };
            } catch (error) {
                console.error(`[PortalAPI] Lỗi khi tải nội dung chứng từ ${documentId}:`, error.message);
                throw error;
            }
        },

        // ====================================================================
        // NHÓM API DANH MỤC HỆ THỐNG (/api/catalogs/*)
        // ====================================================================

        /**
         * Tra cứu danh sách cơ sở y tế (/api/catalogs/providers)
         * @param {Object} [filters={}] Bộ lọc ({ isCashless, keyword })
         * @returns {Promise<Object>}
         */
        async getProviders(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.isCashless !== undefined && filters.isCashless !== '') {
                    params.set('isCashless', filters.isCashless);
                }
                if (filters.keyword) params.set('keyword', filters.keyword);
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/catalogs/providers${qs}`, { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tra cứu danh sách doanh nghiệp bảo hiểm đối tác (/api/catalogs/insurers)
         * @returns {Promise<Object>}
         */
        async getInsurers() {
            try {
                const res = await this.request('/api/catalogs/insurers', { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tự động gợi ý danh sách mã bệnh ICD-10 khớp nhất từ nội dung chẩn đoán (/api/catalogs/icd10/suggest)
         * @param {string} diagnosis Nội dung chẩn đoán tự do
         * @param {number} [limit=5] Số lượng gợi ý tối đa
         * @returns {Promise<Object>}
         */
        async suggestIcd10(diagnosis = '', limit = 5) {
            try {
                const params = new URLSearchParams();
                if (diagnosis) params.set('diagnosis', diagnosis);
                if (limit) params.set('limit', String(limit));
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/catalogs/icd10/suggest${qs}`, { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data : [];
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tra cứu danh mục mã bệnh chuẩn ICD-10 (/api/catalogs/icd10)
         * @param {Object} [filters={}] Bộ lọc ({ keyword, limit })
         * @returns {Promise<Object>}
         */
        async getIcd10Codes(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.keyword) params.set('keyword', filters.keyword);
                if (filters.limit) params.set('limit', String(filters.limit));
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/catalogs/icd10${qs}`, { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data : [];
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tra cứu danh mục hợp đồng bảo hiểm tham chiếu (/api/catalogs/policies)
         * @param {Object} [filters={}] Bộ lọc ({ customerId, keyword })
         * @returns {Promise<Object>}
         */
        async getPolicies(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.customerId) params.set('customerId', filters.customerId);
                if (filters.keyword) params.set('keyword', filters.keyword);
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/catalogs/policies${qs}`, { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Lấy chi tiết đầy đủ một hợp đồng bảo hiểm kèm thông tin khách hàng, DNBH và hồ sơ liên quan (/api/catalogs/policies/:id)
         * @param {string} policyId Mã hợp đồng bảo hiểm
         * @returns {Promise<Object>}
         */
        async getPolicyById(policyId) {
            try {
                const res = await this.request(`/api/catalogs/policies/${encodeURIComponent(policyId)}`, {
                    method: 'GET'
                });
                const raw = res.data || {};
                return {
                    success: true,
                    data: {
                        policy: normalizeRecord(raw.policy || {}),
                        customer: normalizeRecord(raw.customer || {}),
                        insurer: normalizeRecord(raw.insurer || {}),
                        claims: Array.isArray(raw.claims) ? raw.claims.map(normalizeRecord) : []
                    }
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tra cứu danh sách khách hàng để liên kết khi tạo/sửa hợp đồng (/api/catalogs/customers)
         * @param {string} [keyword='']
         * @returns {Promise<Object>}
         */
        async getCustomers(keyword = '') {
            try {
                const qs = keyword ? `?keyword=${encodeURIComponent(keyword)}` : '';
                const res = await this.request(`/api/catalogs/customers${qs}`, { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return { success: true, total: list.length, data: list };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Thêm mới cơ sở y tế / bệnh viện bảo lãnh (POST /api/catalogs/providers)
         */
        async createProvider(payload) {
            try {
                const res = await this.request('/api/catalogs/providers', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
                return {
                    success: true,
                    message: res.message || 'Đã thêm cơ sở y tế thành công.',
                    data: normalizeRecord(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Chỉnh sửa cơ sở y tế / bệnh viện bảo lãnh (PUT /api/catalogs/providers/:id)
         */
        async updateProvider(providerId, payload) {
            try {
                const res = await this.request(`/api/catalogs/providers/${encodeURIComponent(providerId)}`, {
                    method: 'PUT',
                    body: JSON.stringify(payload || {})
                });
                return {
                    success: true,
                    message: res.message || 'Đã cập nhật cơ sở y tế thành công.',
                    data: normalizeRecord(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Xóa một cơ sở y tế / bệnh viện bảo lãnh (DELETE /api/catalogs/providers/:id)
         */
        async deleteProvider(providerId) {
            try {
                const res = await this.request(`/api/catalogs/providers/${encodeURIComponent(providerId)}`, {
                    method: 'DELETE'
                });
                return {
                    success: true,
                    message: res.message || 'Đã xóa cơ sở y tế thành công.',
                    data: normalizeRecord(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Import danh sách cơ sở y tế từ tệp Excel/CSV (POST /api/catalogs/providers/import)
         */
        async importProviders(file) {
            try {
                const formData = new FormData();
                formData.append('file', file);
                const res = await this.request('/api/catalogs/providers/import', {
                    method: 'POST',
                    body: formData
                });
                return {
                    success: true,
                    message: res.message || 'Import danh sách cơ sở y tế hoàn tất.',
                    data: res.data || {}
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tải tệp mẫu Import Cơ sở y tế (GET /api/catalogs/providers/import-template)
         */
        async downloadProviderTemplate(format = 'xlsx') {
            const fmt = format === 'csv' ? 'csv' : 'xlsx';
            return await this.downloadFile(
                `/api/catalogs/providers/import-template?format=${fmt}`,
                `mau-import-co-so-y-te.${fmt}`
            );
        },

        /**
         * Xuất danh sách cơ sở y tế ra Excel/CSV (GET /api/catalogs/providers/export)
         */
        async exportProviders(filters = {}, format = 'xlsx') {
            const params = new URLSearchParams();
            if (filters.isCashless !== undefined && filters.isCashless !== '') {
                params.set('isCashless', filters.isCashless);
            }
            if (filters.keyword) params.set('keyword', filters.keyword);
            const fmt = format === 'csv' ? 'csv' : 'xlsx';
            params.set('format', fmt);
            return await this.downloadFile(
                `/api/catalogs/providers/export?${params.toString()}`,
                `danh-sach-co-so-y-te.${fmt}`
            );
        },

        /**
         * Thêm mới đơn vị bảo hiểm đối tác (POST /api/catalogs/insurers)
         */
        async createInsurer(payload) {
            try {
                const res = await this.request('/api/catalogs/insurers', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
                return {
                    success: true,
                    message: res.message || 'Đã thêm đơn vị bảo hiểm thành công.',
                    data: normalizeRecord(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Chỉnh sửa đơn vị bảo hiểm đối tác (PUT /api/catalogs/insurers/:id)
         */
        async updateInsurer(insurerId, payload) {
            try {
                const res = await this.request(`/api/catalogs/insurers/${encodeURIComponent(insurerId)}`, {
                    method: 'PUT',
                    body: JSON.stringify(payload || {})
                });
                return {
                    success: true,
                    message: res.message || 'Đã cập nhật đơn vị bảo hiểm thành công.',
                    data: normalizeRecord(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Xóa một đơn vị bảo hiểm đối tác (DELETE /api/catalogs/insurers/:id)
         */
        async deleteInsurer(insurerId) {
            try {
                const res = await this.request(`/api/catalogs/insurers/${encodeURIComponent(insurerId)}`, {
                    method: 'DELETE'
                });
                return {
                    success: true,
                    message: res.message || 'Đã xóa đơn vị bảo hiểm thành công.',
                    data: normalizeRecord(res.data)
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Import danh sách đơn vị bảo hiểm từ tệp Excel/CSV (POST /api/catalogs/insurers/import)
         */
        async importInsurers(file) {
            try {
                const formData = new FormData();
                formData.append('file', file);
                const res = await this.request('/api/catalogs/insurers/import', {
                    method: 'POST',
                    body: formData
                });
                return {
                    success: true,
                    message: res.message || 'Import danh sách đơn vị bảo hiểm hoàn tất.',
                    data: res.data || {}
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tải tệp mẫu Import Đơn vị bảo hiểm (GET /api/catalogs/insurers/import-template)
         */
        async downloadInsurerTemplate(format = 'xlsx') {
            const fmt = format === 'csv' ? 'csv' : 'xlsx';
            return await this.downloadFile(
                `/api/catalogs/insurers/import-template?format=${fmt}`,
                `mau-import-don-vi-bao-hiem.${fmt}`
            );
        },

        /**
         * Xuất danh sách đơn vị bảo hiểm ra Excel/CSV (GET /api/catalogs/insurers/export)
         */
        async exportInsurers(filters = {}, format = 'xlsx') {
            const params = new URLSearchParams();
            if (filters.keyword) params.set('keyword', filters.keyword);
            if (filters.status) params.set('status', filters.status);
            const fmt = format === 'csv' ? 'csv' : 'xlsx';
            params.set('format', fmt);
            return await this.downloadFile(
                `/api/catalogs/insurers/export?${params.toString()}`,
                `danh-sach-don-vi-bao-hiem.${fmt}`
            );
        },

        /**
         * Tạo mới hợp đồng bảo hiểm kèm khách hàng (POST /api/catalogs/policies)
         */
        async createPolicy(payload) {
            try {
                const res = await this.request('/api/catalogs/policies', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
                return {
                    success: true,
                    message: res.message || 'Đã tạo hợp đồng mới thành công.',
                    data: res.data || null
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Chỉnh sửa hợp đồng bảo hiểm & khách hàng (PUT /api/catalogs/policies/:id)
         */
        async updatePolicy(policyId, payload) {
            try {
                const res = await this.request(`/api/catalogs/policies/${encodeURIComponent(policyId)}`, {
                    method: 'PUT',
                    body: JSON.stringify(payload || {})
                });
                return {
                    success: true,
                    message: res.message || 'Đã cập nhật hợp đồng thành công.',
                    data: res.data || null
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Xóa một hợp đồng bảo hiểm (DELETE /api/catalogs/policies/:id)
         */
        async deletePolicy(policyId) {
            try {
                const res = await this.request(`/api/catalogs/policies/${encodeURIComponent(policyId)}`, {
                    method: 'DELETE'
                });
                return {
                    success: true,
                    message: res.message || 'Đã xóa hợp đồng thành công.',
                    data: res.data || null
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Import danh sách hợp đồng bảo hiểm từ tệp Excel/CSV (POST /api/catalogs/policies/import)
         */
        async importPolicies(file) {
            try {
                const formData = new FormData();
                formData.append('file', file);
                const res = await this.request('/api/catalogs/policies/import', {
                    method: 'POST',
                    body: formData
                });
                return {
                    success: true,
                    message: res.message || 'Import danh sách hợp đồng hoàn tất.',
                    data: res.data || {}
                };
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tải tệp mẫu Import Hợp đồng (GET /api/catalogs/policies/import-template)
         */
        async downloadPolicyTemplate(format = 'xlsx') {
            const fmt = format === 'csv' ? 'csv' : 'xlsx';
            return await this.downloadFile(
                `/api/catalogs/policies/import-template?format=${fmt}`,
                `mau-import-hop-dong.${fmt}`
            );
        },

        /**
         * Xuất danh sách hợp đồng bảo hiểm ra Excel/CSV (GET /api/catalogs/policies/export)
         */
        async exportPolicies(filters = {}, format = 'xlsx') {
            const params = new URLSearchParams();
            if (filters.keyword) params.set('keyword', filters.keyword);
            if (filters.status) params.set('status', filters.status);
            const fmt = format === 'csv' ? 'csv' : 'xlsx';
            params.set('format', fmt);
            return await this.downloadFile(
                `/api/catalogs/policies/export?${params.toString()}`,
                `danh-sach-hop-dong.${fmt}`
            );
        },

        // ====================================================================
        // SAO LƯU & KHÔI PHỤC DỮ LIỆU (/api/backups)
        // ====================================================================

        /**
         * Lấy danh sách bản sao lưu hiện có (GET /api/backups)
         */
        async getBackups() {
            try {
                const res = await this.request('/api/backups', { method: 'GET' });
                return Array.isArray(res.data) ? res.data : [];
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tạo bản sao lưu mới (POST /api/backups)
         * @param {string} [note=''] Ghi chú tùy chọn
         */
        async createBackup(note = '') {
            try {
                const res = await this.request('/api/backups', {
                    method: 'POST',
                    body: JSON.stringify({ note })
                });
                return res;
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tải xuống tệp gói sao lưu .json.gz (GET /api/backups/:id/download)
         * @param {string} backupId Mã bản sao lưu
         * @param {string} [filename] Tên tệp mặc định
         */
        async downloadBackup(backupId, filename = 'keigo-backup.json.gz') {
            try {
                return await this.downloadFile(
                    `/api/backups/${encodeURIComponent(backupId)}/download`,
                    filename
                );
            } catch (error) {
                throw error;
            }
        },

        /**
         * Khôi phục dữ liệu từ bản sao lưu có sẵn trên máy chủ (POST /api/backups/:id/restore)
         * @param {string} backupId Mã bản sao lưu
         */
        async restoreBackup(backupId) {
            try {
                return await this.request(`/api/backups/${encodeURIComponent(backupId)}/restore`, {
                    method: 'POST'
                });
            } catch (error) {
                throw error;
            }
        },

        /**
         * Tải lên tệp .json.gz từ máy tính để khôi phục dữ liệu (POST /api/backups/restore-upload)
         * @param {File} file Tệp sao lưu .json.gz
         */
        async restoreBackupUpload(file) {
            try {
                const formData = new FormData();
                formData.append('file', file);
                return await this.request('/api/backups/restore-upload', {
                    method: 'POST',
                    body: formData
                });
            } catch (error) {
                throw error;
            }
        },

        /**
         * Xóa bản sao lưu khỏi máy chủ (DELETE /api/backups/:id)
         * @param {string} backupId Mã bản sao lưu
         */
        async deleteBackup(backupId) {
            try {
                return await this.request(`/api/backups/${encodeURIComponent(backupId)}`, {
                    method: 'DELETE'
                });
            } catch (error) {
                throw error;
            }
        }
    };

    // Xuất đối tượng PortalAPI ra phạm vi toàn cục (window)
    window.PortalAPI = PortalAPI;
})(window);
