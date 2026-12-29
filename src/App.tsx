import React, { useEffect, useState } from 'react';
import { ConfirmProvider } from './components/common/ConfirmDialog';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { LoginPage, SetPasswordPage, StatusScreen } from './components/auth/LoginPage';
import { supabase, arrivedToSetPassword } from './lib/supabase';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { KanbanBoard } from './components/board/KanbanBoard';
import { BacklogView } from './components/board/BacklogView';
import { TableView } from './components/board/TableView';
import { MeetingMinutesHub } from './components/notes/MeetingMinutesHub';
import { TeamManagement } from './components/team/TeamManagement';
import { BrandCustomizer } from './components/brand/BrandCustomizer';
import { TaskModal } from './components/board/TaskModal';
import { TimesheetView } from './components/timesheet/TimesheetView';
import { CheckCircle2, AlertCircle } from 'lucide-react';

const MainWorkspaceContent: React.FC = () => {
  const { session, loading, noAccess, accessError, setActiveView, currentUser, activeView, toastMessage, signOut, isAdmin } = useWorkspace();
  const [isCreatingTaskFromHeader, setIsCreatingTaskFromHeader] = useState(false);
  const [meetingRequest, setMeetingRequest] = useState(0); // bumps each time the header's Meeting button is clicked
  const [needsPassword, setNeedsPassword] = useState(arrivedToSetPassword);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') setNeedsPassword(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-sm text-slate-400">
        Loading your workspace…
      </div>
    );
  }
  if (!session) return <LoginPage />;
  if (needsPassword) return <SetPasswordPage onDone={() => setNeedsPassword(false)} />;
  if (noAccess || !currentUser) {
    return (
      <StatusScreen
        title="No access yet"
        text={accessError
          ? `Could not load your account: ${accessError}`
          : "This email isn't part of any organization on My Workboard. Ask your admin to invite you."}
        onSignOut={signOut}
      />
    );
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Top Header */}
      <Header
        onOpenCreateTask={() => setIsCreatingTaskFromHeader(true)}
        onOpenCreateMeeting={() => { setActiveView('notes'); setMeetingRequest(n => n + 1); }}
      />

      {/* Main Container */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Navigation Sidebar */}
        <Sidebar />

        {/* Center Dynamic View */}
        <main className="flex-1 flex flex-col overflow-hidden relative">
          {activeView === 'board' && <KanbanBoard />}
          {activeView === 'backlog' && <BacklogView />}
          {activeView === 'table' && <TableView />}
          {activeView === 'notes' && (
            <MeetingMinutesHub openCreateRequest={meetingRequest} />
          )}
          {activeView === 'team' && <TeamManagement />}
          {activeView === 'brand' && isAdmin && <BrandCustomizer />}
          {activeView === 'timesheet' && <TimesheetView />}
        </main>
      </div>

      {/* Global Quick Create Task Modal */}
      {isCreatingTaskFromHeader && (
        <TaskModal
          task={null}
          initialStatus="todo"
          onClose={() => setIsCreatingTaskFromHeader(false)}
        />
      )}

      {/* Toast Notification Alert */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl text-xs text-white backdrop-blur-xl animate-in slide-in-from-bottom-5">
          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
          <span className="font-medium">{toastMessage}</span>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <WorkspaceProvider>
      <ConfirmProvider>
      <MainWorkspaceContent />
      </ConfirmProvider>
    </WorkspaceProvider>
  );
}
