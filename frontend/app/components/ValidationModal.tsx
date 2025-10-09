'use client';

import { X, AlertTriangle, AlertCircle, CheckCircle } from 'lucide-react';
import { CourseValidationResult } from '@/contexts/ScheduleContext';
import { useClickOutside } from '@/lib/useClickOutside';

interface ValidationModalProps {
  isOpen: boolean;
  onClose: () => void;
  validation: CourseValidationResult | null;
  courseId?: string;
  onConfirm?: () => void;
  showConfirmButton?: boolean;
  onInstructorPermission?: () => void;
}

export function ValidationModal({
  isOpen,
  onClose,
  validation,
  courseId,
  onConfirm,
  showConfirmButton = false,
  onInstructorPermission
}: ValidationModalProps) {
  const modalRef = useClickOutside<HTMLDivElement>(onClose, isOpen);

  if (!isOpen || !validation) return null;

  const hasErrors = validation.errors.length > 0;
  const hasWarnings = validation.warnings.length > 0;
  const hasInstructorPermissionOption = validation.needsInstructorPermission && hasErrors;

  return (
    <div className="fixed inset-0 backdrop-blur-sm bg-white/20 flex items-center justify-center z-50">
      <div
        ref={modalRef}
        className="bg-white rounded-lg p-6 w-full max-w-md mx-4 shadow-2xl border"
      >
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold text-gray-900">
            {hasErrors ? 'Cannot Add Course' : hasWarnings ? 'Course Warning' : 'Course Added'}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {courseId && (
            <div className="text-center">
              <span className="font-medium text-gray-900">{courseId}</span>
            </div>
          )}

          {hasErrors && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-red-700">
                <AlertCircle className="w-5 h-5" />
                <span className="font-medium">Prerequisites Not Met</span>
              </div>
              <ul className="list-disc list-inside text-sm text-red-600 ml-7">
                {validation.errors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
              </ul>
            </div>
          )}

          {hasWarnings && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-yellow-700">
                <AlertTriangle className="w-5 h-5" />
                <span className="font-medium">Recommendations</span>
              </div>
              <ul className="list-disc list-inside text-sm text-yellow-600 ml-7">
                {validation.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          {validation.isValid && !hasWarnings && (
            <div className="flex items-center gap-2 text-green-700">
              <CheckCircle className="w-5 h-5" />
              <span>Course successfully added to your schedule</span>
            </div>
          )}
        </div>

        <div className="flex gap-3 mt-6">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
          >
            {hasErrors ? 'Close' : 'OK'}
          </button>

          {showConfirmButton && !hasErrors && onConfirm && (
            <button
              onClick={() => {
                onConfirm();
                onClose();
              }}
              className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
            >
              Add Anyway
            </button>
          )}

          {hasInstructorPermissionOption && onInstructorPermission && (
            <button
              onClick={() => {
                onInstructorPermission();
                onClose();
              }}
              className="flex-1 px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600"
            >
              I Have Instructor Permission
            </button>
          )}
        </div>

        {hasErrors && !hasInstructorPermissionOption && (
          <div className="mt-4 p-3 bg-gray-50 rounded-lg">
            <p className="text-sm text-gray-700">
              <strong>Suggestion:</strong> Add the missing prerequisite courses to earlier semesters first.
            </p>
          </div>
        )}

        {hasInstructorPermissionOption && (
          <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <p className="text-sm text-amber-900">
              <strong>Instructor Permission Available:</strong>{' '}
              {validation.instructorPermissionContext === 'OR'
                ? 'This course can be taken with instructor permission instead of meeting the prerequisites.'
                : 'This course requires instructor permission in addition to the prerequisites.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}