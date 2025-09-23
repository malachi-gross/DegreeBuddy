'use client';

import { useState } from 'react';
import { Download, Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import { fetchUNCCourseData, type UNCCourseData } from '../../../../../lib/unc-catalog-api';

interface AutofillButtonProps {
  department: string;
  courseNumber: string;
  onAutofillData: (data: AutofillData) => void;
  disabled?: boolean;
}

export interface AutofillData {
  courseData: UNCCourseData;
}

interface AutofillState {
  loading: boolean;
  error: string | null;
  success: boolean;
  stage: 'idle' | 'fetching' | 'complete';
}

const AutofillButton: React.FC<AutofillButtonProps> = ({
  department,
  courseNumber,
  onAutofillData,
  disabled = false
}) => {
  const [state, setState] = useState<AutofillState>({
    loading: false,
    error: null,
    success: false,
    stage: 'idle'
  });

  const canAttemptAutofill = department.trim() && courseNumber.trim() && !disabled;

  const handleAutofill = async () => {
    if (!canAttemptAutofill) return;

    setState({
      loading: true,
      error: null,
      success: false,
      stage: 'fetching'
    });

    try {
      // Step 1: Fetch course data from UNC catalog
      console.log(`Fetching course data for ${department} ${courseNumber}`);
      const courseData = await fetchUNCCourseData(department, courseNumber);

      if (!courseData.found) {
        setState({
          loading: false,
          error: courseData.error || 'Course not found in UNC catalog',
          success: false,
          stage: 'idle'
        });
        return;
      }

      // Success - call the callback with the data
      const autofillData: AutofillData = {
        courseData
      };

      onAutofillData(autofillData);

      setState({
        loading: false,
        error: null,
        success: true,
        stage: 'complete'
      });

      // Reset success state after 3 seconds
      setTimeout(() => {
        setState(prev => ({ ...prev, success: false, stage: 'idle' }));
      }, 3000);

    } catch (error) {
      console.error('Autofill error:', error);
      setState({
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to fetch course data',
        success: false,
        stage: 'idle'
      });
    }
  };

  const getButtonText = () => {
    switch (state.stage) {
      case 'fetching':
        return 'Fetching from catalog...';
      case 'complete':
        return 'Autofill successful!';
      default:
        return 'Attempt Autofill';
    }
  };

  const getButtonIcon = () => {
    if (state.loading) {
      return <Loader2 className="w-4 h-4 animate-spin" />;
    }
    if (state.success) {
      return <CheckCircle className="w-4 h-4" />;
    }
    if (state.error) {
      return <AlertCircle className="w-4 h-4" />;
    }
    return <Download className="w-4 h-4" />;
  };

  const getButtonClasses = () => {
    const baseClasses = "flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md border transition-colors duration-200";

    if (!canAttemptAutofill) {
      return `${baseClasses} bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed`;
    }

    if (state.loading) {
      return `${baseClasses} bg-blue-100 text-blue-700 border-blue-200 cursor-wait`;
    }

    if (state.success) {
      return `${baseClasses} bg-green-100 text-green-700 border-green-200`;
    }

    if (state.error) {
      return `${baseClasses} bg-red-100 text-red-700 border-red-200 hover:bg-red-200`;
    }

    return `${baseClasses} bg-purple-100 text-purple-700 border-purple-200 hover:bg-purple-200`;
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleAutofill}
        disabled={!canAttemptAutofill || state.loading}
        className={getButtonClasses()}
        title={
          !canAttemptAutofill
            ? 'Enter department and course number first'
            : 'Fetch course information from UNC catalog'
        }
      >
        {getButtonIcon()}
        {getButtonText()}
      </button>

      {/* Error message */}
      {state.error && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span className="font-medium">Autofill failed:</span>
          </div>
          <p className="mt-1">{state.error}</p>
          <p className="mt-2 text-xs text-red-500">
            You can still fill out the form manually or try again.
          </p>
        </div>
      )}

      {/* Loading progress */}
      {state.loading && (
        <div className="text-sm text-blue-600 bg-blue-50 border border-blue-200 rounded-md p-3">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="font-medium">
              {state.stage === 'fetching' && 'Fetching course data from UNC catalog...'}
            </span>
          </div>
          <p className="mt-1 text-xs text-blue-500">
            This may take a few seconds.
          </p>
        </div>
      )}

      {/* Success message */}
      {state.success && (
        <div className="text-sm text-green-600 bg-green-50 border border-green-200 rounded-md p-3">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4" />
            <span className="font-medium">Course data loaded successfully!</span>
          </div>
          <p className="mt-1 text-xs text-green-500">
            Review the autofilled information and make any necessary adjustments.
          </p>
        </div>
      )}

      {/* Instructions */}
      {!state.loading && !state.error && !state.success && canAttemptAutofill && (
        <div className="text-xs text-gray-600">
          <p>
            <strong>Note:</strong> This will attempt to fetch course information from the UNC catalog.
            Review all data before saving.
          </p>
        </div>
      )}
    </div>
  );
};

export default AutofillButton;