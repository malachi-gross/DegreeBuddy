'use client';

import { useState } from 'react';
import { Plus, X, Award, BookOpen, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { useSchedule } from '@/contexts/ScheduleContext';
import { courseApi } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { useDebounce } from '@/lib/hooks';
import { useClickOutside } from '@/lib/useClickOutside';

export interface TransferCredit {
  id: string;
  course_id: string;
  course_name: string;
  credits: number;
  type: 'transfer' | 'placement';
}

export function TransferCreditManager() {
  const { transferCredits, addTransferCredit, removeTransferCredit } = useSchedule();
  const [isAddingCredit, setIsAddingCredit] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [creditType, setCreditType] = useState<'transfer' | 'placement'>('transfer');
  const [isExpanded, setIsExpanded] = useState(false);

  const debouncedQuery = useDebounce(searchQuery, 300);

  const { data: courses, isLoading } = useQuery({
    queryKey: ['courses', 'search', debouncedQuery],
    queryFn: () => courseApi.searchCourses(debouncedQuery),
    enabled: debouncedQuery.length > 2 && isAddingCredit,
  });

  const totalTransferCredits = transferCredits
    .filter(credit => credit.type === 'transfer')
    .reduce((sum, credit) => sum + credit.credits, 0);

  const totalPlacementCourses = transferCredits
    .filter(credit => credit.type === 'placement')
    .length;

  // Handle clicking outside the modal to close it
  const closeAddCreditModal = () => {
    setIsAddingCredit(false);
    setSearchQuery('');
  };

  const addCreditModalRef = useClickOutside<HTMLDivElement>(closeAddCreditModal, isAddingCredit);

  const handleAddCredit = (course: any) => {
    const newCredit: TransferCredit = {
      id: `${creditType}-${course.course_id}-${Date.now()}`,
      course_id: course.course_id,
      course_name: course.name,
      credits: creditType === 'transfer' ? (parseInt(course.credits) || 0) : 0,
      type: creditType
    };

    addTransferCredit(newCredit);
    setSearchQuery('');
    setIsAddingCredit(false);
  };

  return (
    <div className="bg-white p-6 rounded-lg border">
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex items-center gap-3 hover:bg-gray-50 p-2 -m-2 rounded-lg transition-colors"
        >
          <Award className="w-6 h-6 text-purple-600" />
          <h2 className="text-lg font-semibold text-gray-900">Prior Credits</h2>
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-gray-700" />
          ) : (
            <ChevronDown className="w-4 h-4 text-gray-700" />
          )}
        </button>
        <button
          onClick={() => setIsAddingCredit(true)}
          className="flex items-center gap-2 px-3 py-1.5 text-sm bg-purple-500 text-white rounded-lg hover:bg-purple-600 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Credit
        </button>
      </div>

      {/* Summary - Always visible */}
      <div className="grid grid-cols-2 gap-4 mb-4 p-3 bg-purple-50 rounded-lg">
        <div>
          <div className="text-xs text-purple-700 uppercase tracking-wide mb-1">
            Transfer Credits
          </div>
          <div className="text-lg font-semibold text-purple-900">
            {totalTransferCredits} credits
          </div>
        </div>
        <div>
          <div className="text-xs text-purple-700 uppercase tracking-wide mb-1">
            Placement Credits
          </div>
          <div className="text-lg font-semibold text-purple-900">
            {totalPlacementCourses} courses
          </div>
        </div>
      </div>

      {/* Credits List - Collapsible */}
      {isExpanded && (
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {transferCredits.length === 0 ? (
            <div className="text-center py-6 text-gray-700">
              <BookOpen className="w-8 h-8 mx-auto mb-2 text-gray-400" />
              <p>No prior credits added</p>
              <p className="text-sm">Add transfer or placement credits to help with planning</p>
            </div>
          ) : (
            transferCredits.map((credit) => (
              <div
                key={credit.id}
                className={`flex items-center justify-between p-3 rounded-lg border ${
                  credit.type === 'transfer'
                    ? 'bg-green-50 border-green-200'
                    : 'bg-blue-50 border-blue-200'
                }`}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{credit.course_id}</span>
                    <span className={`px-2 py-0.5 text-xs rounded-full ${
                      credit.type === 'transfer'
                        ? 'bg-green-100 text-green-700'
                        : 'bg-blue-100 text-blue-700'
                    }`}>
                      {credit.type === 'transfer' ? 'Transfer' : 'Placement'}
                    </span>
                  </div>
                  <div className="text-xs text-gray-700 truncate">{credit.course_name}</div>
                  <div className="text-xs text-gray-700">
                    {credit.type === 'transfer'
                      ? `${credit.credits} credits`
                      : 'No credits awarded'
                    }
                  </div>
                </div>
                <button
                  onClick={() => removeTransferCredit(credit.id)}
                  className="p-1 text-gray-400 hover:text-red-600 transition-colors rounded"
                  title="Remove credit"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Add Credit Modal */}
      {isAddingCredit && (
        <div className="fixed inset-0 backdrop-blur-sm bg-white/20 flex items-center justify-center z-[100]">
          <div
            ref={addCreditModalRef}
            className="bg-white rounded-lg p-6 w-full max-w-2xl mx-4 shadow-2xl border"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">Add Prior Credit</h3>
              <button
                onClick={closeAddCreditModal}
                className="text-gray-700 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Credit Type Selection */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Credit Type
              </label>
              <div className="flex gap-4">
                <label className="flex items-center">
                  <input
                    type="radio"
                    value="transfer"
                    checked={creditType === 'transfer'}
                    onChange={(e) => setCreditType(e.target.value as 'transfer')}
                    className="mr-2"
                  />
                  <span className="text-sm">Transfer Credit (awards credits)</span>
                </label>
                <label className="flex items-center">
                  <input
                    type="radio"
                    value="placement"
                    checked={creditType === 'placement'}
                    onChange={(e) => setCreditType(e.target.value as 'placement')}
                    className="mr-2"
                  />
                  <span className="text-sm">Placement (no credits, satisfies prerequisites)</span>
                </label>
              </div>
            </div>


            {/* Course Search */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Search for Course
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search for courses..."
                  className="w-full px-3 py-2 pl-10 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              </div>
            </div>

            {/* Course Results */}
            {courses && courses.length > 0 && (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {courses.map((course) => (
                  <button
                    key={course.course_id}
                    onClick={() => handleAddCredit(course)}
                    className="w-full text-left p-3 border rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    <div className="font-medium text-sm">{course.course_id}</div>
                    <div className="text-xs text-gray-700 truncate">{course.name}</div>
                    <div className="text-xs text-gray-700">
                      {creditType === 'transfer' ? `${course.credits} credits` : 'No credits awarded'}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {debouncedQuery.length > 2 && courses?.length === 0 && !isLoading && (
              <div className="text-center py-4 text-gray-700">
                No courses found matching "{debouncedQuery}"
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}