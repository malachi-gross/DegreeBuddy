// app/components/planner/CourseReorderModal.tsx
'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, GripVertical } from 'lucide-react';
import { PlannedCourse } from '@/types/planner';
import { cn } from '@/lib/utils';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
} from '@dnd-kit/core';
import { restrictToVerticalAxis, restrictToWindowEdges } from '@dnd-kit/modifiers';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface CourseReorderModalProps {
  semesterName: string;
  courses: PlannedCourse[];
  onReorder: (newOrder: PlannedCourse[]) => void;
  onClose: () => void;
}

interface SortableCourseItemProps {
  course: PlannedCourse;
}

function SortableCourseItem({ course }: SortableCourseItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: course.course_id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'flex items-center gap-3 p-3 bg-white border border-gray-200 rounded-lg hover:border-gray-300 transition-colors',
        isDragging && 'opacity-50 shadow-lg'
      )}
    >
      <button
        {...listeners}
        {...attributes}
        className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-600 flex-shrink-0"
      >
        <GripVertical className="w-5 h-5" />
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="font-medium text-gray-900">{course.course_id}</span>
          {course.credits && (
            <span className="text-sm text-gray-500">({course.credits} cr)</span>
          )}
        </div>
        <p className="text-sm text-gray-600 truncate mt-0.5">{course.name}</p>
      </div>
    </div>
  );
}

export function CourseReorderModal({
  semesterName,
  courses,
  onReorder,
  onClose,
}: CourseReorderModalProps) {
  const [orderedCourses, setOrderedCourses] = useState<PlannedCourse[]>(courses);
  const [activeCourse, setActiveCourse] = useState<PlannedCourse | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const course = orderedCourses.find((c) => c.course_id === active.id);
    setActiveCourse(course || null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    setActiveCourse(null);

    if (over && active.id !== over.id) {
      setOrderedCourses((items) => {
        const oldIndex = items.findIndex((item) => item.course_id === active.id);
        const newIndex = items.findIndex((item) => item.course_id === over.id);

        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

  const handleSave = () => {
    onReorder(orderedCourses);
    onClose();
  };

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  if (!mounted) return null;

  const modalContent = (
    <div
      className="fixed inset-0 backdrop-blur-sm bg-white/20 flex items-center justify-center z-[9999]"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-lg shadow-2xl w-full max-w-md mx-4 border max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b flex items-center justify-between flex-shrink-0">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">Reorder Courses</h2>
            <p className="text-sm text-gray-600 mt-1">{semesterName}</p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-4 flex-1 overflow-y-auto">
          <p className="text-sm text-gray-700 mb-4">
            Drag courses to change their order within this semester
          </p>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            modifiers={[restrictToVerticalAxis, restrictToWindowEdges]}
          >
            <SortableContext
              items={orderedCourses.map((c) => c.course_id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2">
                {orderedCourses.map((course) => (
                  <SortableCourseItem key={course.course_id} course={course} />
                ))}
              </div>
            </SortableContext>

            <DragOverlay>
              {activeCourse ? (
                <div className="flex items-center gap-3 p-3 bg-white border-2 border-blue-500 rounded-lg shadow-lg">
                  <GripVertical className="w-5 h-5 text-gray-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="font-medium text-gray-900">{activeCourse.course_id}</span>
                      {activeCourse.credits && (
                        <span className="text-sm text-gray-500">({activeCourse.credits} cr)</span>
                      )}
                    </div>
                    <p className="text-sm text-gray-600 truncate mt-0.5">{activeCourse.name}</p>
                  </div>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>

          {orderedCourses.length === 0 && (
            <div className="text-center py-8 text-gray-500">
              No courses in this semester
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t flex items-center justify-end gap-3 flex-shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Save Order
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
