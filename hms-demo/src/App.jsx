import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Landing from './Landing.jsx';
import Login from './Login.jsx';
import Toast from './Toast.jsx';
import AppShell, { RequireAuth } from './layout/AppShell.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Reception from './pages/AppointmentsQueue.jsx';
import Assistant from './pages/Assistant.jsx';
import Patient from './pages/Patient.jsx';
import Monitors from './pages/Monitors.jsx';
import Monitor from './pages/Monitor.jsx';
import Doctor from './pages/Doctor.jsx';
import Pharmacy from './pages/Pharmacy.jsx';
import Beds from './pages/Beds.jsx';
import Billing from './pages/Billing.jsx';
import TestBilling from './pages/TestBilling.jsx';
import Samples from './pages/Samples.jsx';
import Laboratory from './pages/Laboratory.jsx';
import Reports from './pages/Reports.jsx';
import ReportPrint from './pages/ReportPrint.jsx';
import ReceiptPrint from './pages/ReceiptPrint.jsx';
import Users from './pages/Users.jsx';
import Settings from './pages/Settings.jsx';
import Collections from './pages/Collections.jsx';
import Account from './pages/Account.jsx';
import Labels from './pages/Labels.jsx';
import Patients from './pages/Patients.jsx';
import Followups from './pages/Followups.jsx';
import RxPrint from './pages/RxPrint.jsx';
import AdmissionPrint from './pages/AdmissionPrint.jsx';
import Mis from './pages/Mis.jsx';
import Referrals from './pages/Referrals.jsx';
import ReferralStatement from './pages/ReferralStatement.jsx';
import { PortalFind, PortalReport } from './pages/Portal.jsx';
import HomeVisits, { HomeBook } from './pages/HomeCollection.jsx';
import Analytics from './pages/Analytics.jsx';
import Workflow from './pages/Workflow.jsx';
import RxLists from './pages/RxLists.jsx';
import ModulePreview from './pages/ModulePreview.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Toast />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/monitor/:id" element={<Monitor />} />
        <Route path="/reports" element={<PortalFind />} />
        <Route path="/r/:token" element={<PortalReport />} />
        <Route path="/home-collection" element={<HomeBook />} />
        <Route path="/report/:id" element={<RequireAuth><ReportPrint /></RequireAuth>} />
        <Route path="/receipt/:id" element={<RequireAuth><ReceiptPrint /></RequireAuth>} />
        <Route path="/labels/:id" element={<RequireAuth><Labels /></RequireAuth>} />
        <Route path="/rx/:id" element={<RequireAuth><RxPrint /></RequireAuth>} />
        <Route path="/admission/:id" element={<RequireAuth><AdmissionPrint /></RequireAuth>} />
        <Route path="/referral/:id" element={<RequireAuth><ReferralStatement /></RequireAuth>} />
        <Route path="/app" element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="reception" element={<Reception />} />
          <Route path="assistant" element={<Assistant />} />
          <Route path="patient" element={<Patient />} />
          <Route path="monitors" element={<Monitors />} />
          <Route path="tests" element={<TestBilling />} />
          <Route path="samples" element={<Samples />} />
          <Route path="home" element={<HomeVisits />} />
          <Route path="laboratory" element={<Laboratory />} />
          <Route path="reports" element={<Reports />} />
          <Route path="doctor" element={<Doctor />} />
          <Route path="pharmacy" element={<Pharmacy />} />
          <Route path="beds" element={<Beds />} />
          <Route path="billing" element={<Billing />} />
          <Route path="users" element={<Users />} />
          <Route path="settings" element={<Settings />} />
          <Route path="collections" element={<Collections />} />
          <Route path="account" element={<Account />} />
          <Route path="patients" element={<Patients />} />
          <Route path="followups" element={<Followups />} />
          <Route path="rxlists" element={<RxLists />} />
          <Route path="mis" element={<Mis />} />
          <Route path="referrals" element={<Referrals />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="workflow" element={<Workflow />} />
          <Route path=":moduleKey" element={<ModulePreview />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
