import React, { useCallback, useEffect, useRef, useState } from 'react';
import logo1325 from '@/assets/1325-ai-logo.png';
import { Helmet } from 'react-helmet-async';
import { Link, useSearchParams } from 'react-router-dom';
import { BrainCircuit, Calendar, ClipboardCheck, FlaskConical, LayoutDashboard, Lock, LogOut, NotebookPen, Receipt, Users, UserCog } from 'lucide-react';
import PilotPatients, { type PilotView } from './workspace/PilotPatients';
import PatientPortal from './workspace/PilotPortal';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { db, Row } from './workspace/hc';
import { Billing, Dashboard, Patients, PriorAuth, Schedule, Team } from './workspace/Screens';
import StartHere from './workspace/StartHere';
import RecordReview from './workspace/RecordReview';
import VisitNotes from './workspace/VisitNotes';
import ClinicIntake from './workspace/ClinicIntake';
import ChartPrep from './workspace/ChartPrep';
import MedicalChronology from './workspace/MedicalChronology';
import CareGuide from './workspace/CareGuide';
import DocumentationCheck from './workspace/DocumentationCheck';
import { ClinicSignIn, CreateSampleClinic, SwitchClinicAccount } from './workspace/ClinicAccountForms';
import { useApprovedViewer, isViewerEmailMismatch } from './ApprovedViewer';
import { EndPrivateSessionButton } from './PrivateSession';
import ExecutiveWalkthrough from './ExecutiveWalkthrough';
import PracticeImpact from './workspace/PracticeImpact';
import SpecialtyExamples from './workspace/SpecialtyExamples';
import EnterpriseReadiness from './EnterpriseReadiness';
import ClinicalSafetyPanel from './ClinicalSafetyPanel';
import DoctorDay from './workspace/DoctorDay';
import SamplePatientChart from './workspace/SamplePatientChart';
import MedicationReview from './workspace/MedicationReview';
import DelegationDesk from './workspace/DelegationDesk';
import ClinicalDataExplorer from './workspace/ClinicalDataExplorer';
import ConnectionPreparation from './workspace/ConnectionPreparation';
import NationalHealthExchange from './workspace/national-exchange/NationalHealthExchange';
import PatientCommunication from './workspace/PatientCommunication';
import BillingPreparation from './workspace/BillingPreparation';
import EnterpriseReliability from './workspace/EnterpriseReliability';
import DoctorEvaluation from './workspace/DoctorEvaluation';
import ExecutiveQuality from './workspace/ExecutiveQuality';
import IdsrReporting from './workspace/IdsrReporting';
import FacilitySelector from './FacilitySelector';
import { DEFAULT_FACILITY_CONTEXT, type FacilityContext } from './workspace/facility-context';
import ProprietaryNotice from './ProprietaryNotice';
import AskKayla from './AskKayla';
import MorningHuddle from './workspace/MorningHuddle';
import TeamMessages from './workspace/TeamMessages';

const NAV = [
  { k: 'ask-kayla', l: 'Ask Kayla', i: BrainCircuit },
  { k: 'doctor-day', l: 'Connected Doctor Day', i: Calendar },
  { k: 'delegation', l: 'Delegation Desk', i: ClipboardCheck },
  { k: 'sample-chart', l: 'Expanded Sample Chart', i: ClipboardCheck },
  { k: 'medication-review', l: 'Medication Review Assistance', i: ClipboardCheck },
  { k: 'data-explorer', l: 'Clinical Data Explorer', i: ClipboardCheck },
  { k: 'idsr', l: 'Kenya IDSR Reporting', i: ClipboardCheck },
  { k: 'connections', l: 'Clinical Connections', i: ClipboardCheck },
  { k: 'national-exchange', l: 'National Health Exchange', i: ClipboardCheck },
  { k: 'portal', l: 'Patient Communication', i: Users },
  { k: 'intake', l: 'Clinic Intake', i: Lock },
  { k: 'dashboard', l: 'Dashboard', i: LayoutDashboard },
  { k: 'pilot-patients', l: 'Pilot Patients (test records)', i: FlaskConical },
  { k: 'patients', l: 'Patients', i: Users },
  { k: 'schedule', l: 'Schedule', i: Calendar },
  { k: 'prep', l: 'Pre-Visit Chart Prep', i: ClipboardCheck },
  { k: 'chronology', l: 'Medical Chronology', i: Calendar },
  { k: 'review', l: 'CME Files & Review', i: BrainCircuit },
  { k: 'notes', l: 'AI Note-Taking', i: NotebookPen },
  { k: 'care', l: 'Care Guide', i: ClipboardCheck },
  { k: 'doccheck', l: 'Billing Documentation Check', i: Receipt },
  { k: 'auth', l: 'Prior Authorization', i: ClipboardCheck },
  { k: 'impact', l: 'Practice Impact', i: ClipboardCheck },
  { k: 'specialties', l: 'Specialty Examples', i: ClipboardCheck },
  { k: 'billing', l: 'Billing Preparation', i: Receipt },
  { k: 'reliability', l: 'Backup, Recovery & Migration', i: ClipboardCheck },
  { k: 'evaluation', l: 'Doctor Evaluation', i: ClipboardCheck },
  { k: 'quality', l: 'Executive Quality Overview', i: LayoutDashboard },
  { k: 'team', l: 'Team', i: UserCog },
];

const Banner = () => (
  <div className="flex items-center justify-center gap-2 bg-mansagold px-4 py-1.5 text-center text-xs font-semibold tracking-wide text-mansablue">
    <Lock className="h-3.5 w-3.5" /> SAMPLE DATA ONLY · Do not enter real patient information · Not yet approved for real patient records
  </div>
);
const Brand = () => (
  <div className="flex items-center gap-2 font-semibold text-mansagold"><img src={logo1325} alt="1325.AI logo" className="h-8 w-8 rounded-md object-contain" /> 1325 Clinical EMR / EHR <span className="text-xs font-normal text-muted-foreground">Private preview · sample data only</span><span className="hidden text-xs font-normal text-foreground/70 sm:inline">Enterprise Edition</span></div>
);

export default function HealthWorkspacePage() {
  const [facilityContext, setFacilityContext] = useState<FacilityContext>(DEFAULT_FACILITY_CONTEXT);
  const { user, loading, authInitialized } = useAuth();
  const approvedViewer = useApprovedViewer();
  const [searchParams] = useSearchParams();
  const [clinic, setClinic] = useState<Row | null | undefined>(undefined);
  const [role, setRole] = useState('');
  const [patients, setPatients] = useState<Row[]>([]);
  const [tab, setTab] = useState('review');
  const [pilotView, setPilotView] = useState<PilotView | undefined>(undefined);
  const [portalMode, setPortalMode] = useState(false);
  const [portalCount, setPortalCount] = useState(0);
  const tourReturnTab = useRef<string | null>(null);
  const [tourRevision, setTourRevision] = useState(0);
  const navigateTab = (next: string) => {
    tourReturnTab.current = null;
    setTourRevision((revision) => revision + 1);
    setTab(next);
  };
  useEffect(() => {
    const view = searchParams.get('view');
    if (view === 'cme') setTab('review');
    else if (view === 'prep') setTab('prep');
    else if (view === 'chronology') setTab('chronology');
    else if (view === 'care') setTab('care');
    else if (view === 'doccheck') setTab('doccheck');
    else if (view === 'pilot') setTab('pilot-patients');
    else if (view === 'boost' || view === 'schedule' || view === 'billing' || view === 'inbox' || view === 'angels') { setPilotView(view); setTab('pilot-patients'); }
    else if (view === 'portal') setPortalMode(true);
  }, [searchParams]);

  const [clinicError, setClinicError] = useState('');
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const userId = user?.id ?? null;
  const currentUser = useRef(userId);
  currentUser.current = userId;
  const requestVersion = useRef(0);
  const patientVersion = useRef(0);

  const loadClinic = useCallback(async (preferredClinicId?: string) => {
    if (!userId) return;
    const version = ++requestVersion.current;
    setClinicError('');
    try {
      // Staff invited by their doctor join automatically once 1325 approved them (server-checked by email).
      let joinedClinic: string | undefined;
      if (!preferredClinicId) {
        try { const { data: claim } = await db.rpc('hc_claim_team_invites'); if (claim?.joined > 0 && claim.clinic_id) joinedClinic = claim.clinic_id; } catch { /* joining is retried on next load */ }
        if (currentUser.current !== userId || version !== requestVersion.current) return;
      }
      const target = preferredClinicId ?? joinedClinic;
      let query = db.from('hc_members').select('role, hc_clinics(*)').eq('user_id', userId);
      if (target) query = query.eq('clinic_id', target);
      const { data, error } = await query.order('created_at').limit(1).maybeSingle();
      if (currentUser.current !== userId || version !== requestVersion.current) return;
      if (error) throw new Error(error.message);
      if (preferredClinicId && !data?.hc_clinics) throw new Error('Your clinic was saved, but workspace access could not be confirmed. Retry opening it; do not create another clinic.');
      setRole(data?.role ?? ''); setClinic(data?.hc_clinics ?? null); setLoadedFor(userId);
    } catch (error) {
      if (currentUser.current !== userId || version !== requestVersion.current) return;
      setClinicError(error instanceof Error ? error.message : 'Clinic access could not be checked.');
      throw error;
    }
  }, [userId]);
  const loadPatients = useCallback(async () => {
    const version = ++patientVersion.current;
    if (!clinic || loadedFor !== userId) return;
    const clinicId = clinic.id;
    try {
      const { data, error } = await db.from('hc_patients').select('*').eq('clinic_id', clinicId).order('last_name');
      if (currentUser.current !== userId || version !== patientVersion.current) return;
      if (error) throw error;
      setClinicError(''); setPatients(data ?? []);
    } catch {
      if (currentUser.current !== userId || version !== patientVersion.current) return;
      setPatients([]); setClinicError('Sample patients could not be loaded. Retry loading; an empty list is not a confirmed empty clinic.');
    }
  }, [clinic, loadedFor, userId]);
  useEffect(() => {
    ++requestVersion.current;
    setClinic(undefined); setRole(''); setPatients([]); setLoadedFor(null); setClinicError('');
    setFacilityContext(DEFAULT_FACILITY_CONTEXT);
    if (userId) void loadClinic().catch(() => {});
    return () => { ++requestVersion.current; };
  }, [userId, loadClinic]);
  useEffect(() => { setPatients([]); void loadPatients(); return () => { ++patientVersion.current; }; }, [loadPatients]);
  // Pilot patient portal: test-patient portals this account was invited to (server-checked).
  useEffect(() => {
    setPortalCount(0);
    if (!userId) return;
    let live = true;
    void (async () => {
      const { data, error } = await db.rpc('hc_portal_my_patients');
      if (live && !error) setPortalCount((data ?? []).length);
    })();
    return () => { live = false; };
  }, [userId]);

  const shellHeader = (
    <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2 border-b-2 border-mansagold theme-clinical-bar px-4 text-foreground shadow-lg">
      <Brand />
      <div className="flex flex-wrap items-center gap-2">{user && clinic && loadedFor === userId && <TeamMessages key={`team-messages:${user.id}:${clinic.id}`} clinicId={clinic.id} userId={user.id} />}{user && clinic && loadedFor === userId && <Button variant="clinicalHelp" aria-pressed={tab === 'ask-kayla'} onClick={() => navigateTab('ask-kayla')}><BrainCircuit />Ask Kayla</Button>}<EnterpriseReadiness /><ClinicalSafetyPanel /><Button variant="ghost" size="sm" asChild><Link to="/health/intake">Clinic intake</Link></Button><Button variant="ghost" size="sm" asChild><Link to="/health/baa">Clinic BAA</Link></Button>{user && portalCount > 0 && <Button variant="ghost" size="sm" aria-pressed={portalMode} onClick={() => setPortalMode(!portalMode)}>{portalMode ? 'Back to clinic' : 'My patient portal'}</Button>}</div>
      {user && <div className="flex items-center gap-3 text-sm"><span className="hidden text-foreground/80 md:inline">{loadedFor === userId ? clinic?.name : ''}</span>
        <Button size="sm" variant="ghost" className="text-foreground hover:bg-foreground/10" onClick={() => supabase.auth.signOut()}><LogOut className="h-4 w-4" /></Button></div>}
    </header>
  );

  const props = { clinicId: clinic?.id, patients, reloadPatients: loadPatients, isOwner: role === 'owner' };
  const current = NAV.find((n) => n.k === tab) ?? NAV[0];
  return (
    <div className="theme-clinical clinical-dashboard-readable dark min-h-screen">
      <Helmet><title>1325 Clinical EMR / EHR Workspace | health.1325.ai</title><meta name="robots" content="noindex" /></Helmet>
      <Banner />
      {shellHeader}
      {user && clinic && loadedFor === userId && <FacilitySelector value={facilityContext} onChange={setFacilityContext} clinicName={clinic.name} />}
      {loading || !authInitialized ? <p role="status" className="p-8 text-muted-foreground">Checking sign-in…</p> : !user ? <ClinicSignIn /> : approvedViewer && isViewerEmailMismatch(user.email, approvedViewer.email) ? <SwitchClinicAccount signedInEmail={user.email ?? ''} approvedEmail={approvedViewer.email} /> : clinicError && clinic === undefined ? <section role="alert" className="mx-auto max-w-lg space-y-4 p-8"><h1 className="text-xl font-semibold">Clinic access could not be checked</h1><p className="text-sm text-muted-foreground">{clinicError}</p><Button variant="outline" onClick={() => { void loadClinic().catch(() => {}); }}>Retry clinic access</Button></section> : loadedFor !== userId || clinic === undefined ? <p role="status" className="p-8 text-muted-foreground">Loading your clinic…</p> : portalMode || (!clinic && portalCount > 0) ? <PatientPortal key={user.id} onBackToClinic={clinic ? () => setPortalMode(false) : undefined} /> : !clinic ? <CreateSampleClinic key={user.id} onDone={loadClinic} /> : (
        <div className="flex">
           <aside aria-label="Workspace menu" className="hidden w-60 shrink-0 flex-col overflow-y-auto overscroll-contain border-r bg-card/80 p-3 md:sticky md:top-0 md:flex md:h-screen md:self-start">
            {NAV.map((n) => (
              <Button variant="ghost" key={n.k} onClick={() => navigateTab(n.k)} className={`mb-1 flex h-auto w-full justify-start gap-3 whitespace-normal rounded-md border-l-2 px-3 py-2 text-left text-sm transition ${tab === n.k ? 'border-mansagold bg-mansagold/10 font-medium text-mansagold' : 'border-transparent text-muted-foreground hover:bg-muted'}`}>
                <n.i className="h-4 w-4" /> {n.l}
              </Button>
            ))}
            <div className="mt-6 rounded-lg border border-mansagold/40 bg-mansagold/5 p-3 text-xs text-muted-foreground"><b className="text-foreground">Kayla Clinical AI</b><br />Organizes records. Doctors make every medical decision.</div>
             <EndPrivateSessionButton className="mt-auto w-full justify-start border-t border-border pt-3" />
          </aside>
          <main className="min-w-0 flex-1 p-4 md:p-8">
            {clinicError && <section role="alert" className="mb-4 space-y-2 text-sm text-destructive"><p>{clinicError}</p><Button variant="outline" onClick={() => { void loadPatients(); }}>Retry loading</Button></section>}
            <div className="mb-4 flex gap-2 overflow-x-auto md:hidden">
              {NAV.map((n) => <Button key={n.k} size="sm" variant={tab === n.k ? 'default' : 'outline'} onClick={() => navigateTab(n.k)}>{n.l}</Button>)}
            </div>
            <p className="text-xs text-muted-foreground">health.1325.ai · {clinic.name}</p>
            <p className="mt-2 text-xs text-muted-foreground">Saved legacy sample entries are retained and unverified. Their dates, treatment, booking, risk and billing examples are not source-verified facts or completed services.</p>
            <StartHere current={tab} onGo={navigateTab} />
            <h1 className="mb-6 text-2xl font-semibold">{current.l}</h1>
            {tab !== 'ask-kayla' && <ExecutiveWalkthrough key={`tour:${user.id}:${clinic.id}:${tourRevision}`} onStep={(next) => { if (tourReturnTab.current === null) tourReturnTab.current = tab; setTab(next); }} onEnd={() => { if (tourReturnTab.current !== null) setTab(tourReturnTab.current); tourReturnTab.current = null; }} />}
            {(tab === 'dashboard' || tab === 'doctor-day') && <MorningHuddle key={`huddle:${user.id}:${clinic.id}`} clinicId={clinic.id} />}
            {tab === 'dashboard' && <Dashboard {...props} go={navigateTab} />}
            {tab === 'ask-kayla' && <AskKayla key={`ask-kayla:${user.id}:${clinic.id}:${tourRevision}`} surface="workspace" clinicId={clinic.id} onNavigate={(next) => { if (NAV.some(item => item.k === next)) navigateTab(next); }} />}
            {tab === 'doctor-day' && <DoctorDay key={`doctor-day:${user.id}:${clinic.id}`} clinicId={clinic.id} clinicRole={role} />}
            {tab === 'delegation' && <DelegationDesk key={`delegation:${user.id}:${clinic.id}`} />}
            {tab === 'sample-chart' && <SamplePatientChart key={`sample-chart:${user.id}:${clinic.id}`} />}
            {tab === 'medication-review' && <MedicationReview key={`medication-review:${user.id}:${clinic.id}`} />}
            {tab === 'data-explorer' && <ClinicalDataExplorer key={`data-explorer:${user.id}:${clinic.id}`} />}
            {tab === 'idsr' && <IdsrReporting key={`idsr:${user.id}:${clinic.id}`} />}
            {tab === 'connections' && <ConnectionPreparation key={`connections:${user.id}:${clinic.id}`} />}
            {tab === 'national-exchange' && <NationalHealthExchange key={`national-exchange:${user.id}:${clinic.id}`} onBack={() => navigateTab('dashboard')} />}
            {tab === 'portal' && <PatientCommunication key={`portal:${user.id}:${clinic.id}`} />}
            {tab === 'intake' && <ClinicIntake clinicId={clinic.id} clinicName={clinic.name} clinicRole={role} signedIn />}
            {tab === 'pilot-patients' && <PilotPatients key={`pilot-patients:${user.id}:${clinic.id}:${pilotView ?? ''}`} clinicId={clinic.id} isOwner={role === 'owner'} userId={user.id} role={role} clinicName={clinic.name} initialView={pilotView} />}
            {tab === 'patients' && <Patients {...props} />}
            {tab === 'schedule' && <Schedule {...props} />}
            {tab === 'prep' && <ChartPrep key={`prep:${user.id}:${clinic.id}`} />}
            {tab === 'chronology' && <MedicalChronology key={`chronology:${user.id}:${clinic.id}`} />}
            {tab === 'review' && <RecordReview clinicId={clinic.id} clinicRole={role} />}
            {tab === 'notes' && <VisitNotes clinicId={clinic.id} clinicRole={role} />}
            {tab === 'care' && <CareGuide key={`care:${user.id}:${clinic.id}`} />}
            {tab === 'doccheck' && <DocumentationCheck key={`doccheck:${user.id}:${clinic.id}`} />}
            {tab === 'auth' && <PriorAuth {...props} />}
            {tab === 'impact' && <PracticeImpact key={`impact:${user.id}:${clinic.id}`} />}
            {tab === 'specialties' && <SpecialtyExamples key={`specialties:${user.id}:${clinic.id}`} />}
            {tab === 'billing' && <BillingPreparation key={`billing:${user.id}:${clinic.id}`} />}
            {tab === 'claims' && <Billing {...props} />}
            {tab === 'reliability' && <EnterpriseReliability key={`reliability:${user.id}:${clinic.id}`} />}
            {tab === 'evaluation' && <DoctorEvaluation key={`evaluation:${user.id}:${clinic.id}`} />}
            {tab === 'quality' && <ExecutiveQuality key={`quality:${user.id}:${clinic.id}:${facilityContext.facilityId}:${facilityContext.department}`} facilityContext={facilityContext} onNavigate={navigateTab} />}
            {tab === 'team' && <Team {...props} />}
          </main>
        </div>
      )}
      <footer className="border-t border-border bg-card px-6 py-4 text-muted-foreground"><ProprietaryNotice /></footer>
    </div>
  );
}
