# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

from datetime import date, timedelta

import pytest
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import User
from curriculum.models import (
    Course, LearningMaterial, Module, Node, StudentNodeProgress, Task,
    TaskSubmission, VideoProgress,
)
from organizations.models import Batch, BatchStudent, Organization, OrganizationMember
from rbac.models import Role


@pytest.fixture
def setup(db):
    org = Organization.objects.create(name="Video Org", slug="video-org")
    student_role, _ = Role.objects.get_or_create(name="student")
    student = User.objects.create_user(email="student@video.test", password="password123")
    member = OrganizationMember.objects.create(
        user=student, organization=org, role=student_role,
    )
    course = Course.objects.create(organization=org, title="Course", status="Published")
    module = Module.objects.create(course=course, title="Module")
    node = Node.objects.create(module=module, title="Video Node")
    LearningMaterial.objects.create(
        node=node, content_type="Video", content_url="https://example.com/video.mp4",
    )
    batch = Batch.objects.create(
        organization=org,
        name="Batch",
        start_date=date.today() - timedelta(days=1),
        end_date=date.today() + timedelta(days=30),
    )
    batch.courses.add(course)
    BatchStudent.objects.create(batch=batch, student=member, course=course)

    client = APIClient()
    client.force_authenticate(user=student)
    kwargs = {
        "org_id": org.id,
        "course_id": course.id,
        "module_id": module.id,
        "node_id": node.id,
    }
    return {
        "client": client, "student": student, "member": member,
        "organization": org, "course": course, "module": module, "node": node,
        "url": reverse("node-video-progress", kwargs=kwargs),
    }


def _is_completed(setup):
    return StudentNodeProgress.objects.filter(
        student=setup["member"], node=setup["node"], status="Completed",
    ).exists()


def test_video_progress_defaults_without_record(setup):
    response = setup["client"].get(setup["url"])

    assert response.status_code == status.HTTP_200_OK
    assert response.data["watch_seconds"] == 0
    assert response.data["completion_percentage"] == 0
    assert response.data["is_completed"] is False
    assert response.data["threshold_percentage"] == 90
    assert response.data["node_completed"] is False
    assert not VideoProgress.objects.filter(node=setup["node"]).exists()


def test_video_below_threshold_blocks_completion(setup):
    response = setup["client"].post(
        setup["url"],
        {"watch_seconds": 45, "video_duration_seconds": 100, "last_position_seconds": 45},
        format="json",
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.data["completion_percentage"] == 45
    assert response.data["is_completed"] is False
    assert response.data["node_completed"] is False
    assert not _is_completed(setup)

    complete = setup["client"].post(
        reverse("node-complete", kwargs={"node_id": setup["node"].id}), {}, format="json",
    )
    assert complete.status_code == status.HTTP_400_BAD_REQUEST
    assert not _is_completed(setup)


def test_reaching_threshold_completes_video_node(setup):
    response = setup["client"].post(
        setup["url"],
        {"watch_seconds": 90, "video_duration_seconds": 100, "last_position_seconds": 90},
        format="json",
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.data["completion_percentage"] == 90
    assert response.data["is_completed"] is True
    assert response.data["node_completed"] is True
    assert _is_completed(setup)

    complete = setup["client"].post(
        reverse("node-complete", kwargs={"node_id": setup["node"].id}), {}, format="json",
    )
    assert complete.status_code == status.HTTP_200_OK


def test_watch_time_is_monotonic_and_clamped_to_duration(setup):
    setup["client"].post(
        setup["url"],
        {"watch_seconds": 80, "video_duration_seconds": 100},
        format="json",
    )
    response = setup["client"].patch(
        setup["url"],
        {"watch_seconds": 20},
        format="json",
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.data["watch_seconds"] == 80
    assert response.data["completion_percentage"] == 80
    assert response.data["is_completed"] is False

    capped = setup["client"].patch(
        setup["url"],
        {"watch_seconds": 500, "last_position_seconds": 500},
        format="json",
    )
    assert capped.data["watch_seconds"] == 100
    assert capped.data["last_position_seconds"] == 100
    assert capped.data["completion_percentage"] == 100
    assert capped.data["is_completed"] is True


def test_last_position_is_saved_for_resume(setup):
    response = setup["client"].post(
        setup["url"],
        {"watch_seconds": 10, "video_duration_seconds": 200, "last_position_seconds": 42.5},
        format="json",
    )

    assert response.data["last_position_seconds"] == 42.5
    progress = VideoProgress.objects.get(student=setup["member"], node=setup["node"])
    assert progress.last_position_seconds == 42.5
    assert progress.first_watched_at is not None
    assert progress.last_watched_at is not None


@override_settings(VIDEO_COMPLETION_THRESHOLD=50)
def test_completion_threshold_is_configurable(setup):
    response = setup["client"].post(
        setup["url"],
        {"watch_seconds": 60, "video_duration_seconds": 100},
        format="json",
    )

    assert response.data["threshold_percentage"] == 50
    assert response.data["is_completed"] is True
    assert response.data["node_completed"] is True


def test_update_validation_rejects_missing_or_negative_values(setup):
    missing_duration = setup["client"].post(
        setup["url"], {"watch_seconds": 10}, format="json",
    )
    assert missing_duration.status_code == status.HTTP_400_BAD_REQUEST
    assert "video_duration_seconds" in missing_duration.data

    negative = setup["client"].post(
        setup["url"],
        {"watch_seconds": -5, "video_duration_seconds": 100},
        format="json",
    )
    assert negative.status_code == status.HTTP_400_BAD_REQUEST


def test_video_progress_is_isolated_per_student(setup):
    setup["client"].post(
        setup["url"],
        {"watch_seconds": 95, "video_duration_seconds": 100},
        format="json",
    )

    other = User.objects.create_user(email="other@video.test", password="password123")
    other_member = OrganizationMember.objects.create(
        user=other, organization=setup["organization"],
        role=Role.objects.get(name="student"),
    )
    BatchStudent.objects.create(
        batch=BatchStudent.objects.get(student=setup["member"]).batch,
        student=other_member,
        course=setup["course"],
    )
    other_client = APIClient()
    other_client.force_authenticate(user=other)

    response = other_client.get(setup["url"])

    assert response.status_code == status.HTTP_200_OK
    assert response.data["watch_seconds"] == 0
    assert response.data["is_completed"] is False
    assert response.data["node_completed"] is False


def test_non_enrolled_and_non_video_and_staff_access(setup):
    outsider = User.objects.create_user(email="outsider@video.test", password="password123")
    OrganizationMember.objects.create(
        user=outsider, organization=setup["organization"],
        role=Role.objects.get(name="student"),
    )
    outsider_client = APIClient()
    outsider_client.force_authenticate(user=outsider)
    assert outsider_client.get(setup["url"]).status_code == status.HTTP_403_FORBIDDEN

    non_video = Node.objects.create(module=setup["module"], title="Reading")
    LearningMaterial.objects.create(
        node=non_video, content_type="Doc", content_url="https://example.com/doc",
    )
    non_video_url = reverse("node-video-progress", kwargs={
        "org_id": setup["organization"].id,
        "course_id": setup["course"].id,
        "module_id": setup["module"].id,
        "node_id": non_video.id,
    })
    response = setup["client"].get(non_video_url)
    assert response.status_code == status.HTTP_400_BAD_REQUEST

    teacher = User.objects.create_user(email="teacher@video.test", password="password123")
    OrganizationMember.objects.create(
        user=teacher, organization=setup["organization"],
        role=Role.objects.get_or_create(name="teacher")[0],
    )
    teacher_client = APIClient()
    teacher_client.force_authenticate(user=teacher)
    assert teacher_client.get(setup["url"]).status_code == status.HTTP_403_FORBIDDEN


def test_video_with_other_requirements_waits_for_all(setup):
    Task.objects.create(node=setup["node"], title="Reflection")
    response = setup["client"].post(
        setup["url"],
        {"watch_seconds": 95, "video_duration_seconds": 100},
        format="json",
    )

    assert response.data["is_completed"] is True
    assert response.data["node_completed"] is False
    assert not _is_completed(setup)

    TaskSubmission.objects.create(
        task=setup["node"].task, student=setup["member"], status="Approved",
    )
    complete = setup["client"].post(
        reverse("node-complete", kwargs={"node_id": setup["node"].id}), {}, format="json",
    )
    assert complete.status_code == status.HTTP_200_OK
    assert _is_completed(setup)
