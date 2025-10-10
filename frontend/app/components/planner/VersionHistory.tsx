// app/components/planner/VersionHistory.tsx
'use client';

import { useState, forwardRef } from 'react';
import { ScheduleVersion } from '@/types/planner';
import { useSchedule } from '@/contexts/ScheduleContext';
import { Clock, Trash2, Edit2, Download, AlertTriangle, X, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

interface VersionHistoryProps {
  onClose: () => void;
}

export const VersionHistory = forwardRef<HTMLDivElement, VersionHistoryProps>(function VersionHistory({ onClose }, ref) {
  const { scheduleVersions, loadScheduleVersion, deleteScheduleVersion, renameScheduleVersion } = useSchedule();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [loadingVersionId, setLoadingVersionId] = useState<string | null>(null);
  const [showConfirmLoad, setShowConfirmLoad] = useState<string | null>(null);

  const handleRename = (versionId: string) => {
    if (editName.trim()) {
      renameScheduleVersion(versionId, editName.trim());
      setEditingId(null);
      setEditName('');
    }
  };

  const handleDelete = (versionId: string) => {
    if (confirm('Are you sure you want to delete this saved version? This cannot be undone.')) {
      deleteScheduleVersion(versionId);
    }
  };

  const handleLoad = (versionId: string) => {
    setShowConfirmLoad(versionId);
  };

  const confirmLoad = () => {
    if (showConfirmLoad) {
      setLoadingVersionId(showConfirmLoad);
      loadScheduleVersion(showConfirmLoad);
      setShowConfirmLoad(null);
      setTimeout(() => {
        setLoadingVersionId(null);
        onClose();
      }, 500);
    }
  };

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  };

  const getVersionStats = (version: ScheduleVersion) => {
    const totalCourses = version.scheduleData.schedule.semesters.reduce(
      (sum, sem) => sum + sem.courses.length,
      0
    );
    const totalCredits = version.scheduleData.schedule.semesters.reduce(
      (sum, sem) => sum + sem.courses.reduce((semSum, course) => semSum + (parseInt(course.credits) || 0), 0),
      0
    );
    const programCount = version.scheduleData.selectedPrograms.length;

    return { totalCourses, totalCredits, programCount };
  };

  return (
    <div className="fixed inset-0 backdrop-blur-sm bg-black/30 flex items-center justify-center z-50">
      <div ref={ref} className="bg-white rounded-lg shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-hidden border">
        {/* Header */}
        <div className="px-6 py-4 border-b bg-gray-50 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">Schedule Version History</h2>
            <p className="text-sm text-gray-700 mt-1">
              Load a previously saved schedule or manage your versions
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5 text-gray-700" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto max-h-[calc(85vh-80px)]">
          {scheduleVersions.length === 0 ? (
            <div className="p-12 text-center">
              <Clock className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No Saved Versions</h3>
              <p className="text-gray-700">
                Save your current schedule to create a version you can come back to later.
              </p>
            </div>
          ) : (
            <div className="p-6 space-y-4">
              {scheduleVersions.map((version) => {
                const stats = getVersionStats(version);
                const isEditing = editingId === version.id;
                const isLoading = loadingVersionId === version.id;

                return (
                  <div
                    key={version.id}
                    className={cn(
                      'border rounded-lg p-4 hover:border-blue-300 transition-all',
                      isLoading && 'bg-blue-50 border-blue-400'
                    )}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-2 mb-2">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleRename(version.id);
                                if (e.key === 'Escape') {
                                  setEditingId(null);
                                  setEditName('');
                                }
                              }}
                              className="flex-1 px-3 py-1 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                              autoFocus
                            />
                            <button
                              onClick={() => handleRename(version.id)}
                              className="p-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                setEditingId(null);
                                setEditName('');
                              }}
                              className="p-1.5 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <h3 className="text-lg font-semibold text-gray-900 mb-1">
                            {version.name}
                          </h3>
                        )}

                        {version.description && (
                          <p className="text-sm text-gray-700 mb-2">{version.description}</p>
                        )}

                        <div className="flex items-center gap-4 text-sm text-gray-700">
                          <div className="flex items-center gap-1">
                            <Clock className="w-4 h-4" />
                            <span>{formatDate(version.savedAt)}</span>
                          </div>
                          <span>•</span>
                          <span>{stats.totalCourses} courses</span>
                          <span>•</span>
                          <span>{stats.totalCredits} credits</span>
                          {stats.programCount > 0 && (
                            <>
                              <span>•</span>
                              <span>{stats.programCount} program{stats.programCount > 1 ? 's' : ''}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingId(version.id);
                            setEditName(version.name);
                          }}
                          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                          title="Rename version"
                        >
                          <Edit2 className="w-4 h-4 text-gray-700" />
                        </button>
                        <button
                          onClick={() => handleDelete(version.id)}
                          className="p-2 hover:bg-red-50 rounded-lg transition-colors"
                          title="Delete version"
                        >
                          <Trash2 className="w-4 h-4 text-red-600" />
                        </button>
                        <button
                          onClick={() => handleLoad(version.id)}
                          disabled={isLoading}
                          className={cn(
                            'px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium',
                            isLoading && 'bg-blue-400 cursor-not-allowed'
                          )}
                        >
                          {isLoading ? 'Loading...' : 'Load'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Confirmation Modal */}
        {showConfirmLoad && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center backdrop-blur-sm">
            <div className="bg-white rounded-lg shadow-xl p-6 max-w-md mx-4">
              <div className="flex items-start gap-3 mb-4">
                <AlertTriangle className="w-6 h-6 text-amber-500 flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">
                    Load This Version?
                  </h3>
                  <p className="text-gray-700 text-sm">
                    This will replace your current schedule with the saved version. Any unsaved changes will be lost.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 justify-end">
                <button
                  onClick={() => setShowConfirmLoad(null)}
                  className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmLoad}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Load Version
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
