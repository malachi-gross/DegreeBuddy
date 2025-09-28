'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, X, GraduationCap, Award } from 'lucide-react';
import { programApi } from '@/lib/api';
import { Program } from '@/types/program';
import { useClickOutside } from '@/lib/useClickOutside';

interface ProgramSelectorProps {
  selectedPrograms: Program[];
  onProgramSelect: (program: Program) => void;
  onProgramRemove: (programId: string) => void;
  maxSelections?: number;
}

export function ProgramSelector({
  selectedPrograms,
  onProgramSelect,
  onProgramRemove,
  maxSelections = 3
}: ProgramSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Handle clicking outside to close dropdown - also locks scroll for consistency
  const dropdownRef = useClickOutside<HTMLDivElement>(() => setIsOpen(false), isOpen, false); // Don't lock scroll for dropdowns

  const { data: allPrograms = [] } = useQuery({
    queryKey: ['programs'],
    queryFn: () => programApi.getPrograms(),
  });

  const filteredPrograms = allPrograms.filter(program =>
    !selectedPrograms.find(selected => selected.program_id === program.program_id) &&
    program.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const canSelectMore = selectedPrograms.length < maxSelections;

  return (
    <div className="relative">
      <div className="space-y-2">
        {selectedPrograms.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {selectedPrograms.map((program) => {
              const Icon = program.program_type === 'Major' ? GraduationCap : Award;
              return (
                <div
                  key={program.program_id}
                  className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium ${
                    program.program_type === 'Major'
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-purple-100 text-purple-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {program.name}
                  <button
                    onClick={() => onProgramRemove(program.program_id)}
                    className="ml-1 hover:bg-gray-200 rounded-full p-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {canSelectMore && (
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="w-full flex items-center justify-between px-4 py-2 border border-gray-300 rounded-lg bg-white hover:bg-gray-50"
            >
              <span className="text-gray-600">
                {selectedPrograms.length === 0
                  ? 'Select your major/minor'
                  : 'Add another program'
                }
              </span>
              <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
              <div className="absolute z-10 mt-1 w-full bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                <div className="p-2 border-b">
                  <input
                    type="text"
                    placeholder="Search programs..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    autoFocus
                  />
                </div>

                <div className="py-1">
                  {filteredPrograms.map((program) => {
                    const Icon = program.program_type === 'Major' ? GraduationCap : Award;
                    return (
                      <button
                        key={program.program_id}
                        onClick={() => {
                          onProgramSelect(program);
                          setIsOpen(false);
                          setSearchTerm('');
                        }}
                        className="w-full px-4 py-2 text-left hover:bg-gray-50 flex items-center gap-3"
                      >
                        <Icon className={`w-4 h-4 ${
                          program.program_type === 'Major' ? 'text-blue-600' : 'text-purple-600'
                        }`} />
                        <div>
                          <div className="font-medium">{program.name}</div>
                          <div className="text-sm text-gray-500">
                            {program.program_type}
                            {program.degree_type && ` • ${program.degree_type}`}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {filteredPrograms.length === 0 && (
                    <div className="px-4 py-3 text-gray-500 text-center">
                      No programs found
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}