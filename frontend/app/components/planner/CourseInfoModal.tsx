// app/components/planner/CourseInfoModal.tsx
'use client';

import { useQuery } from '@tanstack/react-query';
import { X, Clock, BookOpen, GraduationCap, Loader2 } from 'lucide-react';
import { courseApi } from '@/lib/api';
import RequisiteTreeDisplay from '@/app/components/RequisiteTreeDisplay';
import { formatCredits } from '@/lib/utils';
import { useClickOutside } from '@/lib/useClickOutside';

interface CourseInfoModalProps {
  courseId: string;
  onClose: () => void;
}

const formatRequisiteType = (type: string): string => {
  switch (type) {
    case 'prerequisite':
      return 'Prerequisite';
    case 'corequisite':
      return 'Corequisite';
    case 'pre_or_corequisite':
      return 'Pre or Corequisite';
    default:
      return type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ');
  }
};

export function CourseInfoModal({ courseId, onClose }: CourseInfoModalProps) {
  const { data: course, isLoading } = useQuery({
    queryKey: ['course', courseId],
    queryFn: () => courseApi.getCourse(courseId),
  });

  const modalRef = useClickOutside<HTMLDivElement>(onClose, true);

  return (
    <div className="fixed inset-0 backdrop-blur-sm bg-black/30 flex items-center justify-center z-50 p-4">
      <div
        ref={modalRef}
        className="bg-white rounded-lg shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-hidden border"
      >
        {/* Header */}
        <div className="flex justify-between items-center px-6 py-4 border-b bg-gray-50">
          <h2 className="text-xl font-semibold text-gray-900">Course Information</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto max-h-[calc(85vh-80px)]">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            </div>
          ) : !course ? (
            <div className="text-center py-12 px-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                Course Not Found
              </h3>
              <p className="text-gray-700">
                The course "{courseId}" could not be found.
              </p>
            </div>
          ) : (
            <>
              {/* Course Header */}
              <div className="p-6 border-b">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h1 className="text-2xl font-bold text-gray-900 mb-2">
                      {course.course_id}
                    </h1>
                    <h2 className="text-lg text-gray-700">{course.name}</h2>
                  </div>
                  <div className="text-right">
                    <span className="inline-flex items-center px-3 py-1 bg-blue-100 text-blue-800 rounded-full">
                      <Clock className="w-4 h-4 mr-1" />
                      {formatCredits(course.credits)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-sm">
                  <div className="flex items-center text-gray-700">
                    <BookOpen className="w-4 h-4 mr-1" />
                    Department: {course.department_code}
                  </div>
                  {course.grading_status && (
                    <div className="flex items-center text-gray-700">
                      <GraduationCap className="w-4 h-4 mr-1" />
                      {course.grading_status}
                    </div>
                  )}
                  {course.gen_ed && course.gen_ed.length > 0 && (
                    <div className="flex items-center">
                      <span className="text-gray-700 mr-2">Gen Ed:</span>
                      {course.gen_ed.map((ge) => (
                        <span
                          key={ge}
                          className="px-2 py-1 bg-green-100 text-green-800 rounded text-xs mr-1"
                        >
                          {ge}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Description */}
              {course.description && (
                <div className="p-6 border-b">
                  <h3 className="text-lg font-semibold mb-2 text-gray-800">Description</h3>
                  <p className="text-gray-700 whitespace-pre-wrap">
                    {course.description}
                  </p>
                </div>
              )}

              {/* Requisites */}
              {course.requisites && course.requisites.length > 0 && (
                <div className="p-6">
                  <h3 className="text-lg font-semibold mb-4 text-gray-800">Requirements</h3>
                  <div className="space-y-4">
                    {course.requisites.map((rule) => (
                      <div key={rule.id} className="border border-gray-200 rounded-lg p-4">
                        <div className="flex items-center mb-3">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                            {formatRequisiteType(rule.requisiteType)}
                          </span>
                        </div>
                        <div className="bg-gray-50 rounded-lg p-3">
                          <RequisiteTreeDisplay node={rule.expression} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
