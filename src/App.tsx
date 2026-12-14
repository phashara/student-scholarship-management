/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import {
  Award,
  Calendar,
  CheckCircle2,
  Facebook,
  FileText,
  Globe,
  Lock,
  MapPin,
  Megaphone,
  HeartHandshake,
  Phone,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AnnouncementsSection } from './components/AnnouncementsSection';
import { ApplicantListSection } from './components/ApplicantListSection';
import { ApplicationSlipModal } from './components/ApplicationSlipModal';
import { Header } from './components/Header';
const ReviewerDashboard = lazy(() =>
  import('./components/ReviewerDashboard').then((m) => ({ default: m.ReviewerDashboard })),
);
import { ScholarshipForm } from './components/ScholarshipForm';
import { ScoringCriteriaModal } from './components/ScoringCriteriaModal';
import { StatusTracker } from './components/StatusTracker';
import { TimelineSection } from './components/TimelineSection';
import { ApplicationClosedNotice } from './components/ApplicationClosedNotice';
import { loadApplications, loadApplicationsWithFallback, loadTimelineConfig } from './data/scholarshipData';
import {
  clearAllApplicationsOnline,
  deleteApplicationOnline,
  saveTimelineConfigOnline,
  subscribeApplications,
  subscribePublicApplications,
  subscribeTimelineConfig,
  firestoreReadErrorStatus,
  ApplicationReadStatus,
  ReadFailureStatus,
  lookupApplicationStatus,
} from './services/firebaseService';
import { revokePrivateCacheAccess, setPrivateCacheUser } from './utils/offlineStorage';
import { ScholarshipApplication, TimelineConfig, PublishedApplication } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<'form' | 'timeline' | 'announcements' | 'status' | 'applicants' | 'admin'>(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#announcements-awarded') {
      return 'announcements';
    }
    const initialConfig = loadTimelineConfig();
    return initialConfig.systemPhase === 'open' ? 'form' : 'announcements';
  });
  const [applications, setApplications] = useState<ScholarshipApplication[]>([]);
  const [publishedApplications, setPublishedApplications] = useState<PublishedApplication[]>([]);
  const [timelineIsCurrent, setTimelineIsCurrent] = useState(false);
  const [timelineConfig, setTimelineConfig] = useState<TimelineConfig>(loadTimelineConfig);
  const [selectedApplication, setSelectedApplication] = useState<ScholarshipApplication | null>(null);
  const [trackingInitialQuery, setTrackingInitialQuery] = useState<string>('');
  const [isScoringModalOpen, setIsScoringModalOpen] = useState<boolean>(false);
  const [applicationReadStatus, setApplicationReadStatus] = useState<ApplicationReadStatus>('idle');
  const [timelineError, setTimelineError] = useState<ReadFailureStatus | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const lastRefresh = useRef(0);
  const authGenerationRef = useRef(0);
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [isAdminLoginModalOpen, setIsAdminLoginModalOpen] = useState<boolean>(false);
  const needsApplications = ['announcements', 'applicants'].includes(activeTab) || (activeTab === 'admin' && isAdminLoggedIn);
  const visibleApplications = isAdminLoggedIn ? applications : publishedApplications;
  const hasReadError = ['quota-exceeded', 'permission-denied', 'unavailable', 'error'].includes(applicationReadStatus);
  const quotaExceeded = applicationReadStatus === 'quota-exceeded';
  const applicationsAreCurrent = applicationReadStatus === 'server';

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      const generation = ++authGenerationRef.current;
      revokePrivateCacheAccess();
      setIsAdminLoggedIn(false); setApplications([]); setSelectedApplication(null);
      if (!user || !user.emailVerified) { await setPrivateCacheUser(null); return; }
      try {
        const tokenResult = await user.getIdTokenResult();
        if (generation !== authGenerationRef.current) return;
        if (tokenResult.claims.admin !== true) { await setPrivateCacheUser(null); return; }
        await setPrivateCacheUser(user.uid);
        if (generation !== authGenerationRef.current) return;
        const cached = await loadApplicationsWithFallback();
        if (generation !== authGenerationRef.current) return;
        setApplications(cached); setIsAdminLoggedIn(true);
      } catch {
        if (generation !== authGenerationRef.current) return;
        await setPrivateCacheUser(null);
        if (generation !== authGenerationRef.current) return;
        setIsAdminLoggedIn(false); setApplications([]); setSelectedApplication(null);
      }
    });
    setTimelineConfig(loadTimelineConfig());
    return () => {
      ++authGenerationRef.current;
      revokePrivateCacheAccess();
      unsubscribeAuth();
    };
  }, []);

  useEffect(() => {
    if (!needsApplications) { setPublishedApplications([]); setApplicationReadStatus('idle'); return; }
    setApplicationReadStatus('loading');
    if (isAdminLoggedIn) {
      const unsubscribeApps = subscribeApplications(setApplications, undefined, setApplicationReadStatus, true);
      return unsubscribeApps;
    }
    setApplications([]);
    if (!timelineIsCurrent) { setPublishedApplications([]); return; }
    return subscribePublicApplications(timelineConfig, setPublishedApplications, undefined, setApplicationReadStatus);
  }, [refreshVersion, isAdminLoggedIn, needsApplications, timelineIsCurrent, timelineConfig.academicYear, timelineConfig.systemPhase]);

  useEffect(() => {
    const unsubscribeTimeline = subscribeTimelineConfig((remoteConfig) => {
      setTimelineConfig(remoteConfig);
    }, (error) => { setTimelineIsCurrent(false); setTimelineError(firestoreReadErrorStatus(error)); }, (status) => {
      setTimelineIsCurrent(status === 'server');
      if (status === 'server') setTimelineError(null);
    });
    return unsubscribeTimeline;
  }, [refreshVersion]);

  const refreshApplications = () => {
    // A deliberate retry reattaches failed listeners. Avoid rapid repeated reads.
    if (Date.now() - lastRefresh.current < 15000) return;
    lastRefresh.current = Date.now();
    if (isAdminLoggedIn) setApplications(loadApplications());
    setTimelineError(null);
    setRefreshVersion(version => version + 1);
  };

  const handleDeleteApplication = async (appId: string, studentId?: string) => {
    await deleteApplicationOnline(appId, studentId);
    setApplications(prev => prev.filter(app =>
      !(app.id.replace(/^APP-/, 'FSS-') === appId.replace(/^APP-/, 'FSS-') &&
        (!studentId || app.studentId === studentId))
    ));
  };

  const handleClearAllApplications = async (preview: import('./types').ClearApplicationsPreview, confirmation: string) => {
    await clearAllApplicationsOnline(preview, confirmation);
    setRefreshVersion(version => version + 1);
  };

  const handleUpdateTimelineConfig = async (newConfig: TimelineConfig) => {
    const saved = await saveTimelineConfigOnline(newConfig);
    setTimelineConfig(saved);
  };

  const handleApplicationSubmitted = (newApp: ScholarshipApplication) => {
    setSelectedApplication(newApp);
  };

  const handleTrackStudent = (studentId?: string) => {
    if (studentId) {
      setTrackingInitialQuery(studentId);
    }
    setActiveTab('status');
  };

  const handleAdminTabSelect = () => {
    if (isAdminLoggedIn) {
      setActiveTab('admin');
    } else {
      setIsAdminLoginModalOpen(true);
    }
  };

  const handleAdminLogout = async () => {
    ++authGenerationRef.current;
    revokePrivateCacheAccess();
    setIsAdminLoggedIn(false); setApplications([]); setSelectedApplication(null);
    const clearing = setPrivateCacheUser(null);
    try { await signOut(auth); } finally { await clearing; }
    if (activeTab === 'admin') setActiveTab('form');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F2F2F7] text-[#1C1C1E] font-['-apple-system','BlinkMacSystemFont','SF_Pro_Display','SF_Pro_Text','Prompt','Sarabun',sans-serif]">
      {/* iOS Translucent Header with Hamburger & Admin Auth */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        applicationCount={applicationsAreCurrent ? applications.length : undefined}
        onOpenScoringModal={() => setIsScoringModalOpen(true)}
        isAdminLoggedIn={isAdminLoggedIn}
      onAdminLogin={() => {
        setIsAdminLoggedIn(true);
        setActiveTab('admin');
      }}
        onAdminLogout={handleAdminLogout}
        isCloudConnected={applicationsAreCurrent && !hasReadError}
        cloudStatusText={hasReadError ? (quotaExceeded ? 'โควตาฐานข้อมูลเต็ม' : 'ยังอ่านข้อมูลล่าสุดไม่ได้') : applicationsAreCurrent ? 'ยืนยันรายชื่อจากฐานข้อมูลแล้ว' : needsApplications ? 'กำลังตรวจสอบรายชื่อ' : 'ตรวจรายชื่อเมื่อเปิดรายการ'}
        timelineConfig={timelineConfig}
      />

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-28 md:pb-8">
        {timelineError && (
          <div role="status" className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-bold">ยังอ่านกำหนดการล่าสุดไม่ได้</p>
            <p>{timelineError === 'quota-exceeded' ? 'การอ่านกำหนดการถึงโควตาชั่วคราว' : timelineError === 'permission-denied' ? 'ระบบไม่อนุญาตให้อ่านกำหนดการ กรุณาติดต่อเจ้าหน้าที่' : 'กำลังแสดงกำหนดการที่เก็บไว้ ข้อมูลอาจยังไม่เป็นปัจจุบัน'}</p>
            <button type="button" onClick={refreshApplications} className="mt-2 underline">ลองเชื่อมต่ออีกครั้ง</button>
          </div>
        )}
        {(hasReadError || (needsApplications && !applicationsAreCurrent)) && (
          <div role="status" className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-2">
            <p className="font-bold">{hasReadError ? (quotaExceeded ? 'ฐานข้อมูลถึงโควตาการใช้งานชั่วคราว' : applicationReadStatus === 'permission-denied' ? 'ยังไม่ได้รับอนุญาตให้อ่านรายชื่อ กรุณาลองใหม่หรือติดต่อเจ้าหน้าที่' : applicationReadStatus === 'unavailable' ? 'การเชื่อมต่อขัดข้อง ยังอ่านรายชื่อจากฐานข้อมูลไม่ได้' : 'ยังเชื่อมต่อฐานข้อมูลเพื่ออ่านรายชื่อไม่ได้') : 'กำลังตรวจสอบรายชื่อจากฐานข้อมูล'}</p>
            <p>{applications.length > 0 ? `กำลังแสดงข้อมูลเดิมในเครื่อง ${applications.length} ราย ข้อมูลอาจยังไม่ครบหรือไม่เป็นปัจจุบัน` : 'ยังยืนยันจำนวนและรายชื่อผู้สมัครไม่ได้ จึงไม่สามารถสรุปได้ว่าไม่มีผู้สมัครหรือข้อมูลถูกลบ'}</p>
            <p>ผู้ที่สมัครแล้วควรเก็บเลขที่ใบสมัครไว้ หากยังไม่พบชื่อไม่ต้องสมัครซ้ำทันที ติดต่อ 055-961911 เพื่อตรวจสอบ การสมัครใหม่จะสำเร็จต่อเมื่อฐานข้อมูลยืนยันการบันทึกเท่านั้น</p>
            <button type="button" onClick={refreshApplications} className="rounded-full bg-amber-900 px-4 py-2 text-white">ลองเชื่อมต่อฐานข้อมูลอีกครั้ง</button>
            <span className="ml-3 text-xs">ลองใหม่ได้ทุก 15 วินาที</span>
          </div>
        )}
        {(activeTab === 'applicants' || activeTab === 'admin') && hasReadError && applications.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center border border-black/10">
            <h2 className="font-bold text-lg">ยังแสดงข้อมูลผู้สมัครไม่ได้</h2>
            <p className="mt-2 text-sm">รอการเชื่อมต่อฐานข้อมูลสำเร็จ หรือใช้ปุ่มลองเชื่อมต่อด้านบน</p>
          </div>
        ) : <>
        {activeTab === 'form' && (
          timelineConfig.systemPhase === 'open' ? (
            <ScholarshipForm
              onSubmitSuccess={handleApplicationSubmitted}
              timelineConfig={timelineConfig}
            />
          ) : (
            <ApplicationClosedNotice
              timelineConfig={timelineConfig}
              onGoToStatus={() => setActiveTab('status')}
              onGoToAnnouncements={() => setActiveTab('announcements')}
              onGoToTimeline={() => setActiveTab('timeline')}
            />
          )
        )}

        {activeTab === 'timeline' && (
          <TimelineSection
            onStartApplication={() => setActiveTab('form')}
            timelineConfig={timelineConfig}
            onUpdateConfig={handleUpdateTimelineConfig}
            isAdminLoggedIn={isAdminLoggedIn}
          />
        )}

        {activeTab === 'announcements' && (
          <AnnouncementsSection
            applications={visibleApplications}
            timelineConfig={timelineConfig}
            onViewApplication={(app) => setSelectedApplication(app)}
            isAdminLoggedIn={isAdminLoggedIn}
            onRefreshApplications={refreshApplications}
            initialSubTab={typeof window !== 'undefined' && window.location.hash === '#announcements-awarded' ? 'awarded' : 'interview'}
          />
        )}

        {activeTab === 'status' && (
          <StatusTracker
            onLookup={lookupApplicationStatus}
            initialQuery={trackingInitialQuery}
            timelineConfig={timelineConfig}
          />
        )}

        {activeTab === 'applicants' && (
          <ApplicantListSection
            applications={visibleApplications}
            onRefresh={refreshApplications}
            timelineConfig={timelineConfig}
            isAdminLoggedIn={isAdminLoggedIn}
            onDeleteApplication={handleDeleteApplication}
          />
        )}

        {activeTab === 'admin' && (
          isAdminLoggedIn ? (
            <Suspense
              fallback={
                <div className="bg-white rounded-[24px] p-10 text-center border border-black/[0.08] shadow-sm text-sm text-[#8E8E93] my-8">
                  กำลังโหลดหน้าสำหรับคณะกรรมการ...
                </div>
              }
            >
              <ReviewerDashboard
                applications={applications}
                onRefresh={refreshApplications}
                onViewApplication={(app) => setSelectedApplication(app)}
                onOpenScoringModal={() => setIsScoringModalOpen(true)}
                timelineConfig={timelineConfig}
                onUpdateTimelineConfig={handleUpdateTimelineConfig}
                onDeleteApplication={handleDeleteApplication}
                onClearAllApplications={handleClearAllApplications}
                onNavigateToAnnouncements={() => setActiveTab('announcements')}
              />
            </Suspense>
          ) : (
            <div className="bg-white rounded-[24px] p-8 max-w-md mx-auto text-center border border-black/[0.08] shadow-sm space-y-4 my-8">
              <div className="w-14 h-14 rounded-2xl bg-[#5856D6]/10 text-[#5856D6] flex items-center justify-center mx-auto">
                <Lock className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-[#1C1C1E] font-['Prompt',sans-serif]">
                ต้องเข้าสู่ระบบแอดมินก่อน
              </h3>
              <p className="text-xs text-[#8E8E93]">
                กรุณาเข้าสู่ระบบด้วยบัญชีเจ้าหน้าที่เพื่อดูข้อมูลผู้สมัครและคัดกรองทุน
              </p>
              <button
                type="button"
                onClick={() => setIsAdminLoginModalOpen(true)}
                className="w-full py-2.5 rounded-full bg-[#5856D6] text-white text-xs font-bold shadow-md shadow-[#5856D6]/25 cursor-pointer"
              >
                เข้าสู่ระบบเจ้าหน้าที่
              </button>
            </div>
          )
        )}
        </>}
      </main>

      {/* iOS Mobile Floating Bottom Tab Bar (Dock) */}
      <div className="md:hidden fixed bottom-3 inset-x-4 z-40">
        <div className="bg-white/90 backdrop-blur-2xl border border-black/[0.08] shadow-lg shadow-black/10 rounded-full px-2 py-1.5 flex items-center justify-around">
          <button
            onClick={() => setActiveTab('form')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-full transition-all active:scale-95 cursor-pointer ${
              activeTab === 'form'
                ? timelineConfig.systemPhase === 'open' ? 'text-[#007AFF] font-bold' : 'text-amber-700 font-bold'
                : 'text-[#8E8E93]'
            }`}
          >
            {timelineConfig.systemPhase === 'open' ? (
              <>
                <FileText className="w-5 h-5" />
                <span className="text-[10px]">กรอกใบสมัคร</span>
              </>
            ) : (
              <>
                <Lock className={`w-5 h-5 ${activeTab === 'form' ? 'text-amber-700' : 'text-[#8E8E93]'}`} />
                <span className="text-[10px]">ใบสมัคร</span>
              </>
            )}
          </button>

          <button
            onClick={() => setActiveTab('timeline')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-full transition-all active:scale-95 cursor-pointer ${
              activeTab === 'timeline' ? 'text-[#FF9500] font-bold' : 'text-[#8E8E93]'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span className="text-[10px]">กำหนดการ</span>
          </button>

          <button
            onClick={() => setActiveTab('announcements')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-full transition-all active:scale-95 cursor-pointer ${
              activeTab === 'announcements' ? 'text-[#AF52DE] font-bold' : 'text-[#8E8E93]'
            }`}
          >
            <Megaphone className="w-5 h-5" />
            <span className="text-[10px]">ประกาศผล</span>
          </button>

          <button
            onClick={() => setActiveTab('status')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-full transition-all active:scale-95 cursor-pointer ${
              activeTab === 'status' ? 'text-[#34C759] font-bold' : 'text-[#8E8E93]'
            }`}
          >
            <CheckCircle2 className="w-5 h-5" />
            <span className="text-[10px]">เช็กสถานะ</span>
          </button>

          <button
            onClick={() => setActiveTab('applicants')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-full transition-all active:scale-95 cursor-pointer ${
              activeTab === 'applicants' ? 'text-[#007AFF] font-bold' : 'text-[#8E8E93]'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[10px]">รายชื่อ</span>
          </button>

          <button
            onClick={handleAdminTabSelect}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-full transition-all relative active:scale-95 cursor-pointer ${
              activeTab === 'admin' ? 'text-[#5856D6] font-bold' : 'text-[#8E8E93]'
            }`}
          >
            {isAdminLoggedIn ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            <span className="text-[10px]">แอดมิน</span>
            {applications.length > 0 && (
              <span className="absolute top-0 right-2 w-2 h-2 rounded-full bg-[#FF3B30]" />
            )}
          </button>
        </div>
      </div>

      {/* Admin Login Dialog for bottom dock/restricted page */}
      <AdminLoginModal
        isOpen={isAdminLoginModalOpen}
        onClose={() => setIsAdminLoginModalOpen(false)}
        onLoginSuccess={() => {
          setIsAdminLoggedIn(true);
          setActiveTab('admin');
        }}
      />

      {/* Application Slip Modal (iOS Sheet) */}
      {selectedApplication && (
        <ApplicationSlipModal
          application={selectedApplication}
          onClose={() => setSelectedApplication(null)}
          onTrackStatus={() => {
            const sid = selectedApplication.studentId;
            setSelectedApplication(null);
            handleTrackStudent(sid);
          }}
        />
      )}

      {/* Scoring Criteria & Simulator Modal */}
      <ScoringCriteriaModal
        isOpen={isScoringModalOpen}
        onClose={() => setIsScoringModalOpen(false)}
      />

      {/* iOS Styled Footer */}
      <footer className="mt-auto bg-white border-t border-black/[0.05] text-[#8E8E93] text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[#1C1C1E] font-bold text-sm font-['Prompt',sans-serif]">
                <div className="w-7 h-7 rounded-[10px] bg-[#007AFF] text-white flex items-center justify-center font-bold">
                  <Award className="w-4 h-4" />
                </div>
                <span>คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[#636366]">
                Faculty of Social Sciences, Naresuan University
                <br />
                99 หมู่ 9 ถนนพิษณุโลก-นครสวรรค์ ต.ท่าโพธิ์ อ.เมืองพิษณุโลก จ.พิษณุโลก 65000
              </p>
              <a
                href="./donate/"
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#FFF4E5] px-3 py-2 text-[11px] font-semibold text-[#C2410C] transition-colors hover:bg-[#FFE8CC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF9500]"
              >
                <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
                ร่วมบริจาคทุนการศึกษา
              </a>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[#1C1C1E] font-semibold text-xs font-['Prompt',sans-serif]">
                ช่องทางติดต่อ
              </h4>
              <ul className="space-y-1 text-[11px] text-[#636366]">
                <li className="flex items-center gap-1.5">
                  <Phone className="w-3 h-3 text-[#FF9500]" />
                  <span>โทร: {timelineConfig.contactPhone || '055-961911'} (งานกิจการนิสิต)</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <Facebook className="w-3 h-3 text-[#007AFF]" />
                  <span>Facebook: งานกิจการนิสิต คณะสังคมศาสตร์ ม.นเรศวร</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <Globe className="w-3 h-3 text-[#34C759]" />
                  <span>เว็บคณะ: www.socsci.nu.ac.th</span>
                </li>
              </ul>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[#1C1C1E] font-semibold text-xs font-['Prompt',sans-serif]">
                กำหนดการสำคัญ ปีการศึกษา {timelineConfig.academicYear || '2569'}
              </h4>
              <p className="text-[11px] text-[#636366] leading-relaxed">
                • {timelineConfig.steps?.[0]?.title || 'ปิดรับสมัคร'}: {timelineConfig.steps?.[0]?.dateStr || '15 กันยายน 2569'}
                <br />
                • {timelineConfig.steps?.[1]?.title || 'ประกาศผู้มีสิทธิ์สัมภาษณ์'}: {timelineConfig.steps?.[1]?.dateStr || '18 กันยายน 2569'}
                <br />
                • {timelineConfig.steps?.[2]?.title || 'สัมภาษณ์ทุน'}: {timelineConfig.steps?.[2]?.dateStr || '15 ตุลาคม 2569'} {timelineConfig.steps?.[2]?.location ? `ณ ${timelineConfig.steps[2].location}` : ''}
                <br />
                • พิธีมอบทุนการศึกษา: {timelineConfig.steps?.[4]?.dateStr || 'วันศุกร์ที่ 6 พฤศจิกายน 2569 (เวลา 08.30 - 12.00 น.)'}
              </p>
              <p className="text-[10px] text-[#FF3B30] font-semibold">
                * {timelineConfig.criticalNotice?.description || 'หากไม่เข้ารับการสัมภาษณ์ จะถือว่าสละสิทธิ์'}
              </p>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-black/[0.04] flex flex-col sm:flex-row items-center justify-between text-[10px] text-[#8E8E93] gap-2">
            <span>© {timelineConfig.academicYear || '2569'} คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร. All rights reserved.</span>
            <span>Faculty of Social Sciences Scholarship Portal {timelineConfig.academicYear || '2569'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
