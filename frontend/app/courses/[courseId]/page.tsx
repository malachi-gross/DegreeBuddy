// app/courses/[courseId]/page.tsx
'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { ArrowLeft, BookOpen, Clock, GraduationCap, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { courseApi } from '@/lib/api';
import RequisiteTreeDisplay from '@/app/components/RequisiteTreeDisplay';
import { formatCredits } from '@/lib/utils';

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

export default function CourseDetailPage() {
  const params = useParams();
  const courseId = decodeURIComponent(params.courseId as string);

  const { data: course, isLoading: courseLoading } = useQuery({
    queryKey: ['course', courseId],
    queryFn: () => courseApi.getCourse(courseId),
  });


  if (courseLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="text-center py-12">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            Course Not Found
          </h1>
          <p className="text-gray-600 mb-4">
            The course "{courseId}" could not be found.
          </p>
          <Link
            href="/courses"
            className="text-blue-600 hover:text-blue-700 font-medium"
          >
            Browse all courses →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <Link
        href="/courses"
        className="inline-flex items-center text-gray-600 hover:text-gray-900 mb-6"
      >
        <ArrowLeft className="w-4 h-4 mr-1" />
        Back to courses
      </Link>

      <div className="bg-white rounded-lg shadow-sm border">
        <div className="p-6 border-b">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">
                {course.course_id}
              </h1>
              <h2 className="text-xl text-gray-700">{course.name}</h2>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center px-3 py-1 bg-blue-100 text-blue-800 rounded-full">
                <Clock className="w-4 h-4 mr-1" />
                {formatCredits(course.credits)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-sm">
            <div className="flex items-center text-gray-600">
              <BookOpen className="w-4 h-4 mr-1" />
              Department: {course.department_code}
            </div>
            {course.grading_status && (
              <div className="flex items-center text-gray-600">
                <GraduationCap className="w-4 h-4 mr-1" />
                {course.grading_status}
              </div>
            )}
            {course.gen_ed && course.gen_ed.length > 0 && (
              <div className="flex items-center">
                <span className="text-gray-600 mr-2">Gen Ed:</span>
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

        {course.description && (
          <div className="p-6 border-b">
            <h3 className="text-lg font-semibold mb-2 text-gray-800">Description</h3>
            <p className="text-gray-700 whitespace-pre-wrap">
              {course.description}
            </p>
          </div>
        )}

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
      </div>

      <div className="mt-6 bg-blue-50 p-4 rounded-lg">
        <p className="text-sm text-blue-800">
          <strong>Planning tip:</strong> Make sure you've completed all
          prerequisites before enrolling in this course. Corequisites can be
          taken in the same semester.
        </p>
      </div>
    </div>
  );
}