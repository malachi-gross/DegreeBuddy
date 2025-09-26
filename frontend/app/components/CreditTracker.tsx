'use client';

import { GraduationCap, TrendingUp } from 'lucide-react';
import { useSchedule } from '@/contexts/ScheduleContext';

interface CreditTrackerProps {
  targetCredits?: number;
}

export function CreditTracker({ targetCredits = 120 }: CreditTrackerProps) {
  const { schedule, transferCredits } = useSchedule();

  // Calculate transfer credits
  const transferCreditTotal = transferCredits
    .filter(credit => credit.type === 'transfer')
    .reduce((sum, credit) => sum + credit.credits, 0);

  // Calculate scheduled credits across all semesters
  const scheduledCredits = schedule.semesters.reduce((total, semester) => {
    const semesterCredits = semester.courses.reduce((semTotal, course) => {
      return semTotal + (parseInt(course.credits) || 0);
    }, 0);
    return total + semesterCredits;
  }, 0);

  // Total credits = transfer + scheduled
  const totalCredits = transferCreditTotal + scheduledCredits;

  const progressPercentage = Math.min((totalCredits / targetCredits) * 100, 100);
  const remainingCredits = Math.max(targetCredits - totalCredits, 0);

  const getStatusColor = () => {
    if (totalCredits >= targetCredits) return 'text-green-600';
    if (totalCredits >= targetCredits * 0.75) return 'text-blue-600';
    if (totalCredits >= targetCredits * 0.5) return 'text-yellow-600';
    return 'text-gray-600';
  };

  const getProgressBarColor = () => {
    if (totalCredits >= targetCredits) return 'bg-green-500';
    if (totalCredits >= targetCredits * 0.75) return 'bg-blue-500';
    if (totalCredits >= targetCredits * 0.5) return 'bg-yellow-500';
    return 'bg-gray-400';
  };

  const getStatusText = () => {
    if (totalCredits >= targetCredits) return 'Graduation Requirements Met! 🎓';
    if (totalCredits >= targetCredits * 0.75) return 'Senior Standing';
    if (totalCredits >= targetCredits * 0.5) return 'Junior Standing';
    if (totalCredits >= targetCredits * 0.25) return 'Sophomore Standing';
    return 'Freshman Standing';
  };

  return (
    <div className="bg-white p-6 rounded-lg border">
      <div className="flex items-center gap-3 mb-4">
        <GraduationCap className="w-6 h-6 text-blue-600" />
        <h2 className="text-lg font-semibold text-gray-900">Graduation Progress</h2>
      </div>

      <div className="space-y-4">
        {/* Progress Bar */}
        <div>
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium text-gray-700">Credit Progress</span>
            <span className={`text-sm font-medium ${getStatusColor()}`}>
              {totalCredits} / {targetCredits} credits
            </span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-3">
            <div
              className={`h-3 rounded-full transition-all duration-500 ${getProgressBarColor()}`}
              style={{ width: `${progressPercentage}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-gray-500 mt-1">
            <span>0</span>
            <span className="flex items-center gap-1">
              <TrendingUp className="w-3 h-3" />
              {Math.round(progressPercentage)}%
            </span>
            <span>{targetCredits}</span>
          </div>
        </div>

        {/* Credit Breakdown */}
        {transferCreditTotal > 0 && (
          <div className="grid grid-cols-2 gap-4 pt-4 border-t">
            <div>
              <div className="text-xs text-purple-600 uppercase tracking-wide mb-1">
                Transfer Credits
              </div>
              <div className="text-sm font-medium text-purple-700">
                {transferCreditTotal} credits
              </div>
            </div>
            <div>
              <div className="text-xs text-blue-600 uppercase tracking-wide mb-1">
                Scheduled Credits
              </div>
              <div className="text-sm font-medium text-blue-700">
                {scheduledCredits} credits
              </div>
            </div>
          </div>
        )}

        {/* Status Information */}
        <div className="grid grid-cols-2 gap-4 pt-4 border-t">
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">
              Academic Standing
            </div>
            <div className={`text-sm font-medium ${getStatusColor()}`}>
              {getStatusText()}
            </div>
          </div>

          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">
              Credits Remaining
            </div>
            <div className="text-sm font-medium text-gray-900">
              {remainingCredits > 0 ? `${remainingCredits} credits` : 'Complete!'}
            </div>
          </div>
        </div>

        {/* Milestone Information */}
        {totalCredits < targetCredits && (
          <div className="bg-blue-50 p-3 rounded-lg">
            <div className="text-xs font-medium text-blue-800 mb-1">
              Next Milestone
            </div>
            <div className="text-sm text-blue-700">
              {remainingCredits <= 30 ? (
                `${remainingCredits} credits until graduation`
              ) : totalCredits < 30 ? (
                `${30 - totalCredits} credits until Sophomore standing`
              ) : totalCredits < 60 ? (
                `${60 - totalCredits} credits until Junior standing`
              ) : (
                `${90 - totalCredits} credits until Senior standing`
              )}
            </div>
          </div>
        )}

        {/* Graduation Achievement */}
        {totalCredits >= targetCredits && (
          <div className="bg-green-50 p-3 rounded-lg border border-green-200">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-green-600" />
              <div>
                <div className="text-sm font-medium text-green-800">
                  Ready to Graduate!
                </div>
                <div className="text-xs text-green-600">
                  You've completed all credit requirements
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}