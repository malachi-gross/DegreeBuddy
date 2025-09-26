// app/programs/[programId]/page.tsx
'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { ArrowLeft, GraduationCap, BookOpen, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { programApi } from '@/lib/api';
import ProgramRequirementDisplay from '@/app/components/ProgramRequirementDisplay';

export default function ProgramDetailPage() {
  const params = useParams();
  const programId = params.programId as string;

  const { data: program, isLoading: programLoading } = useQuery({
    queryKey: ['program', programId],
    queryFn: () => programApi.getProgram(programId),
  });

  if (programLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      </div>
    );
  }

  if (!program) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="text-center py-12">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            Program Not Found
          </h1>
          <Link
            href="/programs"
            className="text-blue-600 hover:text-blue-700 font-medium"
          >
            Browse all programs →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <Link
        href="/programs"
        className="inline-flex items-center text-gray-600 hover:text-gray-900 mb-6"
      >
        <ArrowLeft className="w-4 h-4 mr-1" />
        Back to programs
      </Link>

      <div className="bg-white rounded-lg shadow-sm border mb-8">
        <div className="p-6 border-b">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">
                {program.name}
              </h1>
              <div className="flex items-center gap-4 text-gray-600">
                <span className="flex items-center">
                  <GraduationCap className="w-5 h-5 mr-1" />
                  {program.program_type === 'major' ? 'Major' : 'Minor'}
                </span>
                {program.degree_type && (
                  <span>{program.degree_type}</span>
                )}
                {program.total_credit_hours && (
                  <span className="flex items-center">
                    <BookOpen className="w-5 h-5 mr-1" />
                    {program.total_credit_hours} credit hours
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {program.requirements && program.requirements.length > 0 && (
          <div className="p-6">
            <h2 className="text-xl font-semibold mb-6 text-gray-800">Requirements</h2>
            <ProgramRequirementDisplay sections={program.requirements} />
          </div>
        )}
      </div>
    </div>
  );
}