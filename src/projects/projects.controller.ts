import { Body, Controller, Post, Req, UseGuards, Get } from '@nestjs/common';
import { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateProjectDto } from './dto/create-project.dto';
import { ProjectsService } from './projects.service';

type RequestWithUser = Request & {
  user: {
    id: string;
    email: string;
  };
};

@Controller('projects')
@UseGuards(JwtAuthGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  createProject(@Req() req: RequestWithUser, @Body() dto: CreateProjectDto) {
    return this.projectsService.createProject(req.user.id, dto);
  }

  @Get()
  getProjects() {
    return this.projectsService.getProjects();
  }
}
